import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest } from 'next/server'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { PUT as editSchool } from '@/app/api/admin/schools/[schoolId]/route'
import { POST as login } from '@/app/api/auth/login/route'
import { POST as submit } from '@/app/api/submissions/route'
import PrincipalReport from '@/components/statistics/PrincipalReport'
import { prisma } from '@/lib/prisma'
import { principalStatistics } from '@/lib/statistics'
import { legacyNotice } from '@/lib/statistics-score'
import { principalWorkbook } from '@/lib/statistics-workbook'
import { createV1Fixture } from './fixtures/v1'

const directory = mkdtempSync(join(tmpdir(), 'survey-v1-source-'))
const source = join(directory, '旧库 #1.db')
const digest = () => createHash('sha256').update(readFileSync(source)).digest('hex')
let original: string
const run = () => spawnSync('npm', ['run', '--silent', 'import-v1', '--', '--from', source], { encoding: 'utf8' })

beforeAll(() => { createV1Fixture(source); original = digest() })
afterAll(() => rmSync(directory, { recursive: true, force: true }))

it('目标只有学科也拒绝；核对失败返回非零并回滚全部业务表', async () => {
  const subject = await prisma.subject.create({ data: { name: '已存在', order: 1 } })
  const nonempty = run()
  expect(nonempty.status).toBe(1)
  expect(nonempty.stderr).toContain('有数据的表：Subject')
  await prisma.subject.delete({ where: { id: subject.id } })
  // 只给临时目标库加触发器，模拟落库分值与旧库不一致。
  await prisma.$executeRawUnsafe('CREATE TRIGGER distort AFTER INSERT ON Answer BEGIN UPDATE Answer SET score = 0 WHERE id = NEW.id; END')
  const failed = run()
  expect(failed.status).toBe(1)
  expect(failed.stderr).toContain('核对失败')
  expect(await prisma.school.count()).toBe(0)
  expect(await prisma.answer.count()).toBe(0)
  expect(digest()).toBe(original)
  await prisma.$executeRawUnsafe('DROP TRIGGER distort')
})

it('使用正式命令迁移、逐校逐期核数和核分，保留原密码、补班及匿名历史统计', async () => {
  const result = run()
  expect(result.status, result.stderr).toBe(0)
  const report = JSON.parse(result.stdout)
  expect(report.imported).toEqual({ School: 2, SchoolClass: 5, User: 2, Subject: 4, Period: 2, PeriodSubject: 3,
    Question: 2, Teacher: 0, TeachingAssignment: 0, GradeSubjectExclusion: 0, Submission: 4, Answer: 10 })
  expect(report.skipped).toEqual({ count: 1, reasons: [{ reason: '分值不在选项里', count: 1 }] })
  expect(report.verification.ok).toBe(true)
  expect(report.verification.papers.map((p: Record<string, number>) => [p.periodId, p.schoolId, p.oldCount, p.newCount]))
    .toEqual([[11,8,3,3], [11,19,0,0], [24,8,0,0], [24,19,1,1]])
  expect(report.verification.subjects).toHaveLength(4)
  for (const [periodId, schoolId, subject, n, mean] of [[11,8,'语文',3,1],[11,8,'数学',3,3],[11,8,'科学',3,5],[24,19,'数学',1,2]]) {
    expect(report.verification.subjects).toContainEqual({ periodId, schoolId, subject, oldCount: n, newCount: n, oldMean: mean, newMean: mean })
  }
  expect(digest()).toBe(original)
  expect(await prisma.school.findUniqueOrThrow({ where: { id: 8 } })).toMatchObject({ code: 'FIXP', stage: 'PRIMARY', registrationCode: expect.stringMatching(/^\d{6}$/) })
  expect(await prisma.school.findUniqueOrThrow({ where: { id: 19 } })).toMatchObject({ stage: 'HIGH' })
  expect(await prisma.period.findUniqueOrThrow({ where: { id: 24 } })).toMatchObject({ isActive: true, startDate: new Date(1725148800000), endDate: new Date(4102444800000) })
  expect(await prisma.question.findUniqueOrThrow({ where: { id: 16 } })).toMatchObject({ order: 2, content: '讲解是否清楚', options: [
    { label: '偶尔', score: 1 }, { label: '经常', score: 3 }, { label: '总是', score: 5 },
  ] })
  let adminCookie = ''
  for (const username of ['fixture-admin', 'fixture-principal']) {
    const response = await login(new NextRequest('http://localhost/api/auth/login', { method: 'POST',
      body: JSON.stringify({ username, password: 'fixture-password' }) }))
    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toBeTruthy()
    if (username === 'fixture-admin') adminCookie = response.headers.get('set-cookie')!.split(';')[0]
  }
  expect(await prisma.answer.count({ where: { teacherId: null } })).toBe(10)
  const group = await prisma.schoolClass.findFirstOrThrow({ where: { schoolId: 8, grade: '一年级', name: '9班' } })
  expect(await prisma.submission.count({ where: { classId: group.id } })).toBe(3)
  const math = await prisma.subject.findFirstOrThrow({ where: { name: '数学' } })
  await prisma.period.update({ where: { id: 11 }, data: { isActive: true, endDate: new Date(Date.now() + 86400000) } })
  const submitMath = (attemptId: string) => submit(new NextRequest('http://localhost/api/submissions', {
    method: 'POST', headers: { 'Idempotency-Key': attemptId }, body: JSON.stringify({ periodId: 11, classId: group.id,
      answers: [{ questionId: 16, subjectId: math.id, score: 5 }] }),
  }))
  const attemptId = randomUUID()
  expect((await submitMath(attemptId)).status).toBe(400)
  expect(await prisma.submission.findUnique({ where: { attemptId } })).toBeNull()
  const teacher = await prisma.teacher.create({ data: { schoolId: 8, name: '新任老师', phone: '13900000011', source: 'SELF',
    assignments: { create: { classId: group.id, subjectId: math.id } } } })
  const schoolEdit = (grade: string, name: string) => editSchool(new NextRequest('http://localhost/api/admin/schools/8', {
    method: 'PUT', headers: { cookie: adminCookie }, body: JSON.stringify({ name, code: 'FIXP', stage: 'PRIMARY',
      grades: [{ name: '一年级', classCount: 2 }, { name: '二年级', classCount: 1 }], exclusions: [{ grade, subjectId: math.id }] }),
  }), { params: Promise.resolve({ schoolId: '8' }) })
  expect((await schoolEdit('二年级', '夹具小学')).status).toBe(200)
  expect((await schoolEdit('一年级', '冲突修改')).status).toBe(409)
  expect(await prisma.school.findUniqueOrThrow({ where: { id: 8 } })).toMatchObject({ name: '夹具小学' })
  expect(await prisma.gradeSubjectExclusion.findMany({ where: { schoolId: 8 } })).toMatchObject([{ grade: '二年级' }])
  expect(await prisma.schoolClass.findUniqueOrThrow({ where: { id: group.id } })).toMatchObject({ name: '9班' })
  const data = await principalStatistics(8, 11)
  expect(data.legacyOnly).toBe(true)
  expect(data.teachers).toEqual([])
  expect(data.subjects.every(s => !s.teachers.length)).toBe(true)
  expect(data.subjects.map(s => [s.name, s.mean])).toEqual([['语文',20], ['数学',60], ['科学',100]])
  expect(data.classes.find(c => c.id === group.id)).toMatchObject({ count: 3, mean: 60 })
  expect(data.questions[0]).toMatchObject({ count: 3, mean: 60 })
  expect(renderToStaticMarkup(createElement(PrincipalReport, { data, scopeKey: '11' }))).toContain(legacyNotice)
  const book = principalWorkbook(data)
  expect(book.getWorksheet('教师统计说明')?.getCell('A2').value).toBe(legacyNotice)
  expect(book.getWorksheet('老师与班级明细')).toBeUndefined()
  expect(book.getWorksheet('各班整体得分')?.rowCount).toBe(4)
  // 同一期后来有带老师的答卷：老师维度只计这一份，全校仍保留四份。
  expect((await submitMath(attemptId)).status).toBe(200)
  expect(await prisma.answer.findFirstOrThrow({ where: { submission: { attemptId } } })).toMatchObject({
    teacherId: teacher.id, subjectId: math.id, score: 5, maxScore: 5,
  })
  const mixed = await principalStatistics(8, 11)
  expect(mixed.legacyOnly).toBe(false)
  expect(mixed.school.count).toBe(4)
  expect(mixed.teachers[0]).toMatchObject({ count: 1, classes: [expect.objectContaining({ count: 1 })] })
  expect(principalWorkbook(mixed).getWorksheet('老师与班级明细')?.getCell('E2').value).toBe(1)
})
