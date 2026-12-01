import { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { RequestError } from './response'
import { classOrder } from './schools'
import { MIN_SUBMISSIONS, type Score } from './statistics-score'
type Db = Prisma.TransactionClient
type Scope = { periodId: number | null, schoolId?: number, grade?: string, subjectId?: number }
const columns = {
  all: Prisma.sql`0 + 0`, school: Prisma.sql`s.schoolId`, grade: Prisma.sql`c.grade`,
  subject: Prisma.sql`a.subjectId`, teacher: Prisma.sql`a.teacherId`,
  group: Prisma.sql`s.classId`, question: Prisma.sql`a.questionId`,
}
type Dimension = keyof typeof columns
type Distribution = Score & { median?: number, highest?: number, lowest?: number }
const noScore: Score = { count: 0 }
const noDistribution: Distribution = { count: 0 }
type Key = number | bigint | string
type Bucket = { k1: Key, k2: Key, k3: Key, k4?: Key, count: bigint, mean: number | null }

function lookup<Row extends Bucket, Value>(rows: Row[], empty: Value, read: (row: Row) => Value) {
  const key = (a: Key, b: Key, c: Key, d: Key = 0) => JSON.stringify([String(a), String(b), String(c), String(d)])
  const index = new Map(rows.map(row => [key(row.k1, row.k2, row.k3, row.k4), read(row)]))
  return (a: Key = 0, b: Key = 0, c: Key = 0, d: Key = 0) => index.get(key(a, b, c, d)) ?? empty
}

function readScore(row: Bucket): Score {
  return row.mean === null ? { count: Number(row.count) } : { count: Number(row.count), mean: row.mean }
}

function source(scope: Scope) {
  return Prisma.sql`FROM Submission s
    JOIN SchoolClass c ON c.id = s.classId
    LEFT JOIN Answer a ON a.submissionId = s.id
    WHERE s.periodId = ${scope.periodId}
    ${scope.schoolId === undefined ? Prisma.empty : Prisma.sql`AND s.schoolId = ${scope.schoolId}`}
    ${scope.grade === undefined ? Prisma.empty : Prisma.sql`AND c.grade = ${scope.grade}`}
    ${scope.subjectId === undefined ? Prisma.empty : Prisma.sql`AND a.subjectId = ${scope.subjectId}`}`
}
const percent = Prisma.sql`100.0 * a.score / a.maxScore`

async function scores(db: Db, scope: Scope, first: Dimension, second: Dimension = 'all', third: Dimension = 'all', fourth?: Dimension) {
  const rows = await db.$queryRaw<Bucket[]>(Prisma.sql`
    SELECT ${columns[first]} AS k1, ${columns[second]} AS k2, ${columns[third]} AS k3,
      ${fourth ? Prisma.sql`${columns[fourth]} AS k4,` : Prisma.empty} COUNT(DISTINCT s.id) AS count,
      CASE WHEN COUNT(DISTINCT s.id) >= ${MIN_SUBMISSIONS} THEN ROUND(AVG(${percent}), 1) END AS mean
    ${source(scope)} ${first === 'teacher' ? Prisma.sql`AND a.teacherId IS NOT NULL` : Prisma.empty} GROUP BY k1, k2, k3 ${fourth ? Prisma.sql`, k4` : Prisma.empty}`)
  return lookup(rows, noScore, readScore)
}

// The mean weights individual answers. The percentile and extremes weight each questionnaire once.
async function distributions(db: Db, scope: Scope, second: Dimension = 'all', third: Dimension = 'all') {
  const rows = await db.$queryRaw<(Bucket & { median: number, highest: number, lowest: number })[]>(Prisma.sql`
    WITH papers AS (
      SELECT a.teacherId AS k1, ${columns[second]} AS k2, ${columns[third]} AS k3, s.id,
        SUM(${percent}) AS total, COUNT(a.id) AS answers, AVG(${percent}) AS value
      ${source(scope)} AND a.teacherId IS NOT NULL GROUP BY k1, k2, k3, s.id
    ), ranked AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY k1,k2,k3 ORDER BY value,id) AS position,
        COUNT(*) OVER (PARTITION BY k1,k2,k3) AS n FROM papers
    )
    SELECT k1,k2,k3, COUNT(*) AS count,
      CASE WHEN COUNT(*) >= ${MIN_SUBMISSIONS} THEN ROUND(SUM(total)/SUM(answers),1) END AS mean,
      CASE WHEN COUNT(*) >= ${MIN_SUBMISSIONS} THEN ROUND(AVG(CASE WHEN position IN ((n+1)/2,(n+2)/2) THEN value END),1) END AS median,
      CASE WHEN COUNT(*) >= ${MIN_SUBMISSIONS} THEN ROUND(MAX(value),1) END AS highest,
      CASE WHEN COUNT(*) >= ${MIN_SUBMISSIONS} THEN ROUND(MIN(value),1) END AS lowest
    FROM ranked GROUP BY k1,k2,k3`)
  return lookup(rows, noDistribution, (row): Distribution => row.mean === null ? readScore(row) : ({
    ...readScore(row), median: row.median, highest: row.highest, lowest: row.lowest,
  }))
}

export async function reportingPeriods(requested?: number) {
  const now = new Date()
  const rows = await prisma.period.findMany({ select: { id: true, name: true, isActive: true, startDate: true, endDate: true },
    orderBy: [{ startDate: 'desc' }, { id: 'desc' }] })
  const periods = rows.map(p => ({ id: p.id, name: p.name, current: p.isActive && p.startDate <= now && now <= p.endDate }))
  const period = requested === undefined ? periods.find(p => p.current) : periods.find(p => p.id === requested)
  if (requested !== undefined && !period) throw new RequestError('调研期不存在', 404)
  return { periods, period: period ?? null }
}

async function periodSubjects(db: Db, scope: Scope) {
  if (scope.periodId === null) return []
  return db.subject.findMany({ where: { OR: [
    { periods: { some: { periodId: scope.periodId } } },
    { answers: { some: { submission: { periodId: scope.periodId, schoolId: scope.schoolId } } } },
  ] }, select: { id: true, name: true }, orderBy: [{ order: 'asc' }, { id: 'asc' }] })
}

async function overview(db: Db, schoolId: number, periodId: number | null) {
  const school = await db.school.findUniqueOrThrow({ where: { id: schoolId }, select: {
    name: true, _count: { select: { teachers: true, classes: true } },
  } })
  const dims = periodId === null ? null : await reportDimensions(db, { schoolId, periodId })
  const participation = periodId === null ? [] : await db.submission.groupBy({
    by: ['classId'], where: { schoolId, periodId },
  })
  const schoolScore = await scores(db, { schoolId, periodId }, 'all')
  return { name: school.name, ...schoolScore(), participating: participation.filter(c => dims?.eligible.has(c.classId)).length,
    classes: dims?.eligible.size ?? school._count.classes, teachers: school._count.teachers }
}

export function principalOverview(schoolId: number, periodId: number | null) {
  return prisma.$transaction(tx => overview(tx, schoolId, periodId))
}

async function reportDimensions(db: Db, scope: Scope & { periodId: number }) {
  const allClasses = await db.schoolClass.findMany({ where: { schoolId: scope.schoolId }, orderBy: classOrder,
    select: { id: true, schoolId: true, grade: true, name: true } })
  const allSubjects = await periodSubjects(db, scope)
  const groups = allClasses.filter(c => !scope.grade || c.grade === scope.grade)
  const subjects = allSubjects.filter(s => !scope.subjectId || s.id === scope.subjectId)
  const exclusions = await db.gradeSubjectExclusion.findMany({ where: { schoolId: scope.schoolId } })
  const excluded = new Set(exclusions.map(e => JSON.stringify([e.schoolId, e.grade, e.subjectId])))
  const eligible = new Set(groups.filter(c => subjects.some(s =>
    !excluded.has(JSON.stringify([c.schoolId, c.grade, s.id])))).map(c => c.id))
  const questions = await db.question.findMany({ where: { periodId: scope.periodId }, orderBy: { order: 'asc' },
    select: { id: true, content: true, order: true } })
  return { groups, eligible, subjects, questions, options: { grades: [...new Set(allClasses.map(c => c.grade))], subjects: allSubjects } }
}

type Dimensions = Awaited<ReturnType<typeof reportDimensions>>

async function comparisons(db: Db, scope: Scope, dims: Dimensions) {
  const grades = [...new Set(dims.groups.map(c => c.grade))]
  const byGrade = await scores(db, scope, 'grade')
  const bySubject = await scores(db, scope, 'subject')
  const byGradeSubject = await scores(db, scope, 'grade', 'subject')
  return {
    grades: grades.map(name => ({ name, ...byGrade(name) })),
    subjects: dims.subjects.map(s => ({ ...s, ...bySubject(s.id) })),
    gradeSubjects: grades.flatMap(grade => dims.subjects.map(s => ({
      grade, subjectId: s.id, subject: s.name, ...byGradeSubject(grade, s.id),
    }))),
  }
}

async function questionScores(db: Db, scope: Scope, dims: Dimensions) {
  const byQuestion = await scores(db, scope, 'question')
  return dims.questions.map(q => ({ ...q, ...byQuestion(q.id) }))
}

export function principalStatistics(schoolId: number, periodId: number, grade?: string, subjectId?: number) {
  return prisma.$transaction(async db => {
    const scope = { schoolId, periodId, grade, subjectId }
    const detailScope = { schoolId, periodId, grade }
    const dims = await reportDimensions(db, scope)
    const school = await db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { name: true } })
    const attribution = await db.answer.aggregate({ where: { submission: { schoolId, periodId } },
      _count: { _all: true, teacherId: true } })
    const hasLegacyAnswers = attribution._count._all > attribution._count.teacherId
    const legacyOnly = hasLegacyAnswers && attribution._count.teacherId === 0
    const roster = legacyOnly ? [] : await db.teacher.findMany({ where: { schoolId }, select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }] })

    // Union current slots with historical answer attribution, including zero-paper assignments.
    const slots = await db.$queryRaw<{ teacherId: bigint, classId: bigint, subjectId: bigint }[]>(Prisma.sql`
      SELECT t.teacherId, t.classId, t.subjectId FROM TeachingAssignment t
      JOIN SchoolClass c ON c.id = t.classId JOIN PeriodSubject ps ON ps.subjectId = t.subjectId
      WHERE c.schoolId = ${schoolId} AND ps.periodId = ${periodId}
      ${grade === undefined ? Prisma.empty : Prisma.sql`AND c.grade = ${grade}`}
      UNION SELECT a.teacherId, s.classId, a.subjectId ${source(detailScope)} AND a.teacherId IS NOT NULL`)
    const assignments = new Map<number, Map<number, Set<number>>>()
    for (const row of slots) {
      const id = Number(row.teacherId), sub = Number(row.subjectId)
      const entry = assignments.get(id) ?? new Map<number, Set<number>>()
      const classes = entry.get(sub) ?? new Set<number>()
      classes.add(Number(row.classId))
      entry.set(sub, classes)
      assignments.set(id, entry)
    }
    const byTeacher = await distributions(db, detailScope)
    const bySubject = await distributions(db, detailScope, 'subject')
    const byClass = await distributions(db, detailScope, 'subject', 'group')
    const byQuestion = await scores(db, detailScope, 'teacher', 'question')
    const bySubjectQuestion = await scores(db, detailScope, 'teacher', 'subject', 'question')
    const byTeacherClass = await distributions(db, detailScope, 'group')
    const byClassQuestion = await scores(db, detailScope, 'teacher', 'group', 'question')
    const bySubjectClassQuestion = await scores(db, detailScope, 'teacher', 'subject', 'group', 'question')
    const teachers = roster.filter(t => subjectId ? assignments.get(t.id)?.has(subjectId) : !grade || assignments.has(t.id))
      .map(t => {
        const assigned = assignments.get(t.id)
        const subjects = dims.options.subjects.filter(s => assigned?.has(s.id)).map(s => {
          const classes = dims.groups.filter(c => assigned?.get(s.id)?.has(c.id)).map(c => ({
            id: c.id, grade: c.grade, name: c.name, subjectId: s.id, subject: s.name, ...byClass(t.id, s.id, c.id),
          }))
          return {
            subjectId: s.id, name: s.name, ...bySubject(t.id, s.id), classes,
            questions: dims.questions.map(q => ({ ...q, ...bySubjectQuestion(t.id, s.id, q.id) })),
            classQuestions: Object.fromEntries(classes.map(c => [c.id,
              dims.questions.map(q => bySubjectClassQuestion(t.id, s.id, c.id, q.id))])),
          }
        })
        const classSubjects = subjects.flatMap(s => s.classes)
        const classIds = new Set(classSubjects.map(c => c.id))
        const groups = dims.groups.filter(c => classIds.has(c.id)).map(c => ({
          id: c.id, grade: c.grade, name: c.name, ...byTeacherClass(t.id, c.id),
        }))
        const all = { ...byTeacher(t.id), classes: classSubjects, groups,
          classQuestions: Object.fromEntries(groups.map(c => [c.id,
            dims.questions.map(q => byClassQuestion(t.id, c.id, q.id))])),
          questions: dims.questions.map(q => ({ ...q, ...byQuestion(t.id, q.id) })) }
        const current = subjects.find(s => s.subjectId === subjectId) ?? all
        return { ...t, ...(subjectId ? bySubject(t.id, subjectId) : byTeacher(t.id)),
          classes: current.classes, questions: current.questions, subjects, all }
      }).sort(byMean)
    const total = await scores(db, scope, 'all')
    const classes = await scores(db, scope, 'group')
    const charts = await comparisons(db, scope, dims)
    return { kind: 'principal' as const, options: dims.options, legacyOnly, hasLegacyAnswers,
      classes: dims.groups.map(c => ({ ...c, ...classes(c.id) })),
      school: { ...school, ...total(), classes: dims.eligible.size, participating: dims.groups.filter(c => dims.eligible.has(c.id) && classes(c.id).count).length,
        teachers: teachers.filter(t => t.count > 0).length },
      ...charts, subjects: charts.subjects.map(sub => ({ ...sub,
        teachers: teachers.filter(t => assignments.get(t.id)?.has(sub.id))
          .map(t => ({ id: t.id, name: t.name, ...bySubject(t.id, sub.id) })).sort(byMean),
      })), questions: await questionScores(db, scope, dims), teachers }
  })
}

function byMean(a: Score, b: Score) { return (b.mean ?? -1) - (a.mean ?? -1) }

async function platformOverview(db: Db, periodId: number | null) {
  const schools = await db.school.count()
  if (periodId === null) return { schools, count: 0, filled: 0, slots: 0 }
  const count = await db.submission.count({ where: { periodId } })
  const [coverage] = await db.$queryRaw<{ slots: bigint, filled: bigint }[]>`
    SELECT COUNT(*) AS slots, COUNT(t.id) AS filled
    FROM SchoolClass c JOIN PeriodSubject ps ON ps.periodId = ${periodId}
    LEFT JOIN GradeSubjectExclusion e ON e.schoolId = c.schoolId AND e.grade = c.grade AND e.subjectId = ps.subjectId
    LEFT JOIN TeachingAssignment t ON t.classId = c.id AND t.subjectId = ps.subjectId
    WHERE e.subjectId IS NULL`
  return { schools, count, filled: Number(coverage.filled), slots: Number(coverage.slots) }
}

export function adminOverview(periodId: number | null) {
  return prisma.$transaction(tx => platformOverview(tx, periodId))
}

export function adminStatistics(periodId: number, filters: { schoolId?: number, grade?: string, subjectId?: number } = {}) {
  return prisma.$transaction(async db => {
    const scope = { ...filters, periodId }
    const schools = await db.school.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } })
    const school = schools.find(s => s.id === scope.schoolId)
    if (scope.schoolId !== undefined && !school) throw new RequestError('学校不存在', 404)
    const dims = await reportDimensions(db, scope)
    const byClass = await scores(db, scope, 'group', 'all')
    const total = await scores(db, scope, 'all', 'all')
    const classes = dims.groups.map(c => ({ ...c, ...byClass(c.id) }))
    const overview = { ...total(), participating: classes.filter(c => dims.eligible.has(c.id) && c.count > 0).length, classes: dims.eligible.size }
    const shared = { options: { ...dims.options, schools }, overview, questions: await questionScores(db, scope, dims) }
    if (school) {
      return { ...shared, kind: 'school' as const, school, classes, ...await comparisons(db, scope, dims) }
    }
    const bySchool = await scores(db, scope, 'school', 'all')
    const bySubject = await scores(db, scope, 'school', 'subject')
    const byQuestion = await scores(db, scope, 'school', 'question')
    return { ...shared, kind: 'district' as const, subjects: dims.subjects,
      schools: schools.map(s => {
        const groups = classes.filter(c => c.schoolId === s.id && dims.eligible.has(c.id))
        return { ...s, ...bySchool(s.id), participating: groups.filter(c => c.count > 0).length, classes: groups.length,
          subjects: dims.subjects.map(sub => ({ ...sub, ...bySubject(s.id, sub.id) })),
          questions: dims.questions.map(q => ({ ...q, ...byQuestion(s.id, q.id) })),
        }
      }) }
  })
}

export type PrincipalStatistics = Awaited<ReturnType<typeof principalStatistics>>
export type AdminStatistics = Awaited<ReturnType<typeof adminStatistics>>
export type ReportingPeriods = Awaited<ReturnType<typeof reportingPeriods>>
