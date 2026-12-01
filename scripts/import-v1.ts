// 保留旧主键，使账号、调研期、题目和答卷之间的引用直接映射到新库。
import 'dotenv/config'
import { PrismaClient, Prisma } from '@prisma/client'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { newRegistrationCode } from '../lib/registration-code'
import { storedOptions } from '../lib/forms'
import { makeClasses } from '../lib/classes'

type Db = Prisma.TransactionClient
const names = z.array(z.string().min(1))
async function counts(db: Db) {
  // 包括目标库里可能额外存在的业务表。Prisma 迁移记录和 SQLite 自身的表不参与空库判定。
  const tables = await db.$queryRawUnsafe<{ name: string }[]>(`
    SELECT name FROM main.sqlite_schema WHERE type = 'table' AND name NOT GLOB 'sqlite_*'
      AND name <> '_prisma_migrations' ORDER BY name`)
  const result: Record<string, number> = Object.create(null)
  for (const { name } of tables) {
    const identifier = '"' + name.replaceAll('"', '""') + '"'
    const [row] = await db.$queryRawUnsafe<{ n: bigint }[]>('SELECT COUNT(*) AS n FROM main.' + identifier)
    result[name] = Number(row.n)
  }
  return result
}

function stage(grades: string[]) {
  if (grades.some(g => g.includes('高'))) return 'HIGH'
  if (grades.some(g => /初|[七八九]年级/.test(g))) return 'MIDDLE'
  return 'PRIMARY'
}

async function copySchools(db: Db) {
  const schools = await db.$queryRawUnsafe<{ id: bigint, grades: string, classCount: bigint }[]>(
    'SELECT id, grades, classCount FROM legacy.School ORDER BY id')
  for (const school of schools) {
    const schoolId = Number(school.id)
    const configured = [...new Set(names.parse(JSON.parse(school.grades)))]
    const seen = await db.$queryRawUnsafe<{ grade: string, name: string }[]>(
      'SELECT grade, className AS name FROM legacy.Submission WHERE schoolId = ? GROUP BY grade, className ORDER BY MIN(id)', schoolId)
    const grades = [...new Set([...configured, ...seen.map(c => c.grade)])]
    await db.$executeRawUnsafe(`INSERT INTO main.School (id, name, code, createdAt, stage, registrationCode)
      SELECT id, name, code, createdAt, ?, ? FROM legacy.School WHERE id = ?`, stage(grades), newRegistrationCode(), schoolId)
    const classes = makeClasses(configured.map(name => ({ name, classCount: Number(school.classCount) })))
    const classKey = (grade: string, name: string) => JSON.stringify([grade, name])
    const existing = new Set(classes.map(c => classKey(c.grade, c.name)))
    const nextOrder = new Map(configured.map(g => [g, Number(school.classCount)]))
    for (const { grade, name } of seen) {
      if (existing.has(classKey(grade, name))) continue
      const order = (nextOrder.get(grade) ?? 0) + 1
      classes.push({ grade, name, gradeOrder: grades.indexOf(grade) + 1, order })
      nextOrder.set(grade, order)
    }
    await db.schoolClass.createMany({ data: classes.map(c => ({ schoolId, ...c })) })
  }
}

async function copyPeriodData(db: Db) {
  const periods = await db.$queryRawUnsafe<{ id: bigint, subjects: string }[]>('SELECT id, subjects FROM legacy.Period ORDER BY id')
  const configured = periods.map(p => ({ id: Number(p.id), names: [...new Set(names.parse(JSON.parse(p.subjects)))] }))
  const observed = await db.$queryRawUnsafe<{ name: string }[]>('SELECT DISTINCT subject AS name FROM legacy.Answer ORDER BY subject')
  const subjects = [...new Set([...configured.flatMap(p => p.names), ...observed.map(s => s.name)])]
  const saved = await db.subject.createManyAndReturn({ data: subjects.map((name, i) => ({ name, order: i + 1 })) })
  const ids = new Map(saved.map(s => [s.name, s.id]))
  await db.$executeRawUnsafe(`INSERT INTO main.Period (id, name, startDate, endDate, isActive, createdAt)
    SELECT id, name, startDate, endDate, isActive, createdAt FROM legacy.Period`)
  await db.periodSubject.createMany({ data: configured.flatMap(p => p.names.map(name => ({ periodId: p.id, subjectId: ids.get(name)! }))) })
  const questions = await db.$queryRawUnsafe<{ id: bigint, options: string }[]>('SELECT id, options FROM legacy.Question')
  for (const q of questions) {
    if (!storedOptions.safeParse(JSON.parse(q.options)).success) throw new Error('题目 ' + q.id + ' 的选项无法作为有效量表导入')
  }
  await db.$executeRawUnsafe(`INSERT INTO main.Question (id, periodId, "order", content, options, createdAt)
    SELECT id, periodId, "order", content, json(options), createdAt FROM legacy.Question`)
}

async function copyResponses(db: Db) {
  await db.$executeRawUnsafe(`INSERT INTO main.Submission (id, periodId, schoolId, classId, createdAt)
    SELECT s.id, s.periodId, s.schoolId, c.id, s.createdAt FROM legacy.Submission s
    LEFT JOIN main.SchoolClass c ON c.schoolId = s.schoolId AND c.grade = s.grade AND c.name = s.className`)
  // 临时视图仅读旧表，同时给出可复核的跳过原因。
  await db.$executeRawUnsafe(`CREATE TEMP VIEW source_answers AS
    SELECT a.*, s.schoolId, s.periodId,
      (SELECT MAX(json_extract(value, '$.score')) FROM json_each(q.options)) AS maxScore,
      CASE WHEN s.id IS NULL THEN '答卷不存在' WHEN q.id IS NULL THEN '题目不存在'
        WHEN q.periodId <> s.periodId THEN '题目不属于该调研期'
        WHEN NOT EXISTS (SELECT 1 FROM json_each(q.options) WHERE json_extract(value, '$.score') = a.score)
        THEN '分值不在选项里' END AS reason
    FROM legacy.Answer a LEFT JOIN legacy.Submission s ON s.id = a.submissionId
    LEFT JOIN legacy.Question q ON q.id = a.questionId`)
  await db.$executeRawUnsafe(`INSERT INTO main.Answer (id, submissionId, questionId, subjectId, teacherId, score, maxScore)
    SELECT a.id, a.submissionId, a.questionId, sub.id, NULL, a.score, a.maxScore
    FROM temp.source_answers a JOIN main.Subject sub ON sub.name = a.subject WHERE a.reason IS NULL`)
  const skipped = await db.$queryRawUnsafe<{ reason: string, n: bigint }[]>(
    'SELECT reason, COUNT(*) AS n FROM temp.source_answers WHERE reason IS NOT NULL GROUP BY reason ORDER BY reason')
  return skipped.map(r => ({ reason: r.reason, count: Number(r.n) }))
}

async function reconcile(db: Db) {
  const papers = await db.$queryRawUnsafe<{ periodId: bigint, period: string, schoolId: bigint, school: string, oldCount: bigint, newCount: bigint }[]>(`
    SELECT p.id AS periodId, p.name AS period, sc.id AS schoolId, sc.name AS school,
      (SELECT COUNT(*) FROM legacy.Submission WHERE periodId = p.id AND schoolId = sc.id) AS oldCount,
      (SELECT COUNT(*) FROM main.Submission WHERE periodId = p.id AND schoolId = sc.id) AS newCount
    FROM legacy.Period p CROSS JOIN legacy.School sc ORDER BY p.id, sc.id`)
  const scores = await db.$queryRawUnsafe<{ periodId: bigint, schoolId: bigint, subject: string, oldCount: bigint,
    newCount: bigint, oldSum: bigint, newSum: bigint, oldMean: number | null, newMean: number | null }[]>(`
    WITH old AS (
      SELECT periodId, schoolId, subject, COUNT(*) AS n, SUM(score) AS total, AVG(score) AS mean
      FROM temp.source_answers WHERE reason IS NULL GROUP BY periodId, schoolId, subject
    ), imported AS (
      SELECT s.periodId, s.schoolId, sub.name AS subject, COUNT(*) AS n, SUM(a.score) AS total, AVG(a.score) AS mean
      FROM main.Answer a JOIN main.Submission s ON s.id = a.submissionId JOIN main.Subject sub ON sub.id = a.subjectId
      GROUP BY s.periodId, s.schoolId, sub.name
    ), keys AS (SELECT periodId, schoolId, subject FROM old UNION SELECT periodId, schoolId, subject FROM imported)
    SELECT k.*, COALESCE(old.n,0) AS oldCount, COALESCE(i.n,0) AS newCount, COALESCE(old.total,0) AS oldSum,
      COALESCE(i.total,0) AS newSum, old.mean AS oldMean, i.mean AS newMean
    FROM keys k LEFT JOIN old USING(periodId,schoolId,subject)
    LEFT JOIN imported i USING(periodId,schoolId,subject) ORDER BY k.periodId,k.schoolId,k.subject`)
  return {
    ok: papers.every(p => p.oldCount === p.newCount) && scores.every(s => s.oldCount === s.newCount && s.oldSum === s.newSum),
    papers: papers.map(p => ({ ...p, periodId: Number(p.periodId), schoolId: Number(p.schoolId),
      oldCount: Number(p.oldCount), newCount: Number(p.newCount) })),
    subjects: scores.map(s => ({ periodId: Number(s.periodId), schoolId: Number(s.schoolId), subject: s.subject,
      oldCount: Number(s.oldCount), newCount: Number(s.newCount), oldMean: s.oldMean, newMean: s.newMean })),
  }
}

async function main() {
  const [, , flag, from, ...extra] = process.argv
  if (flag !== '--from' || !from || extra.length) throw new Error('用法：npm run import-v1 -- --from <旧库路径>')
  const source = statSync(from)
  if (!source.isFile()) throw new Error('旧库路径必须是文件')
  const db = new PrismaClient()
  try {
    // 让 Prisma 按 DATABASE_URL 和 schema 位置解析目标路径，也识别指向旧库的硬链接。
    const [target] = await db.$queryRawUnsafe<{ file: string }[]>('PRAGMA database_list')
    const destination = statSync(target.file)
    if (source.dev === destination.dev && source.ino === destination.ino) throw new Error('旧库和目标库是同一个文件')
    const report = await db.$transaction(async tx => {
      const existing = await counts(tx)
      const [answerSchema] = await tx.$queryRawUnsafe<{ nullable: bigint }[]>(`
        SELECT COUNT(*) AS nullable FROM pragma_table_info('Answer')
        WHERE name = 'teacherId' AND "notnull" = 0`)
      if (!Number(answerSchema.nullable) || Object.keys(Prisma.ModelName).some(name => !(name in existing))) {
        throw new Error('目标库缺少所需的表或字段，请先运行 prisma migrate deploy')
      }
      const occupied = Object.keys(existing).filter(name => existing[name] > 0)
      if (occupied.length) throw new Error('导入需要已迁移的业务空库，有数据的表：' + occupied.join('、'))
      const uri = pathToFileURL(resolve(from))
      uri.searchParams.set('mode', 'ro')
      await tx.$executeRawUnsafe('ATTACH DATABASE ? AS legacy', uri.href)
      await copySchools(tx)
      await tx.$executeRawUnsafe(`INSERT INTO main.User (id, username, password, role, schoolId, createdAt)
        SELECT id, username, password, role, schoolId, createdAt FROM legacy.User`)
      await copyPeriodData(tx)
      const reasons = await copyResponses(tx)
      const result = { imported: await counts(tx), skipped: { count: reasons.reduce((n, r) => n + r.count, 0), reasons },
        verification: await reconcile(tx) }
      if (!result.verification.ok) throw new Error('核对失败，已回滚。\n' + JSON.stringify(result, null, 2))
      return result
    }, { timeout: 30 * 60_000 })
    console.log(JSON.stringify(report, null, 2))
  } finally { await db.$disconnect() }
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
