import ExcelJS from 'exceljs'
import { teacherQuestionRows } from '@/components/statistics/TeacherDetail'
import { NextRequest } from 'next/server'
import { beforeAll, describe, expect, it } from 'vitest'
import { GET as principalStats } from '@/app/api/principal/statistics/route'
import { GET as principalExport } from '@/app/api/principal/export/route'
import { GET as adminStats } from '@/app/api/admin/statistics/route'
import { GET as adminExport } from '@/app/api/admin/export/route'
import { GET as principalPeriods } from '@/app/api/principal/periods/route'
import { adminOverview, principalStatistics, reportingPeriods, type AdminStatistics, type PrincipalStatistics } from '@/lib/statistics'
import { prisma } from '@/lib/prisma'
import { cookieName, signSession } from '@/lib/session'

const ctx = { params: Promise.resolve({}) }
const req = (cookie: string, query = '') => new NextRequest('http://localhost/' + query, { headers: { cookie } })

describe('S10 统计与导出', () => {
  let schoolId: number, otherId: number, periodId: number, inactiveId: number
  let mathId: number, chineseId: number
  let principal: string, admin: string, teacher: string
  beforeAll(async () => {
    const school = await prisma.school.create({ data: { name: '甲校', code: 'A', registrationCode: '123456', stage: 'PRIMARY' } })
    const other = await prisma.school.create({ data: { name: '乙校', code: 'B', registrationCode: '123456', stage: 'PRIMARY' } })
    schoolId = school.id
    otherId = other.id
    const makeClass = (schoolId: number, grade: string, order: number) => prisma.schoolClass.create({ data: {
      schoolId, grade, gradeOrder: order, name: '一班', order: 1,
    } })
    const first = await makeClass(schoolId, '一年级', 1)
    const second = await makeClass(schoolId, '二年级', 2)
    const empty = await makeClass(schoolId, '三年级', 3)
    const foreignClass = await makeClass(otherId, '七年级', 7)
    const math = await prisma.subject.create({ data: { name: '数学', order: 1 } })
    const chinese = await prisma.subject.create({ data: { name: '语文', order: 2 } })
    mathId = math.id
    chineseId = chinese.id
    const makePeriod = (isActive: boolean) => prisma.period.create({ data: {
      name: isActive ? '本期' : '另一期', isActive, startDate: new Date(Date.now() - 86400000), endDate: new Date(Date.now() + 86400000),
      subjects: { create: [math, chinese].map(s => ({ subjectId: s.id })) },
      questions: { create: [5, 4].map((max, i) => ({ order: i + 1, content: '题目' + i,
        options: Array.from({ length: max + 1 }, (_, score) => ({ score, label: String(score) })) })) },
    }, include: { questions: { orderBy: { order: 'asc' } } } })
    const period = await makePeriod(true)
    const inactive = await makePeriod(false)
    periodId = period.id
    inactiveId = inactive.id
    const makeTeacher = (id: number, name: string, phone: string) => prisma.teacher.create({
      data: { schoolId: id, name, phone, source: 'IMPORT' },
    })
    const a = await makeTeacher(schoolId, '甲老师', '13100000001')
    const b = await makeTeacher(schoolId, '乙老师', '13100000002')
    const foreign = await makeTeacher(otherId, '外校老师', '13100000003')
    // First-grade maths has since been reassigned from A to B. The third grade has no papers.
    await prisma.teachingAssignment.createMany({ data: [first, empty].map(c => ({
      teacherId: b.id, classId: c.id, subjectId: math.id,
    })) })
    const pair = (teacherId: number, subjectId: number, values: number[], p = period) => values.map((score, i) => ({
      teacherId, subjectId, score, questionId: p.questions[i].id, maxScore: [5, 4][i],
    }))
    for (const values of [[5, 2], [1, 2], [3, 0]]) {
      await prisma.submission.create({ data: { periodId, schoolId, classId: first.id,
        answers: { create: [...pair(a.id, math.id, values), ...pair(b.id, chinese.id, [5, 4])] } } })
    }
    await prisma.submission.create({ data: { periodId, schoolId, classId: second.id,
      answers: { create: [...pair(a.id, math.id, [5, 4]), ...pair(a.id, chinese.id, [5, 4])] } } })
    await prisma.submission.create({ data: { periodId, schoolId: otherId, classId: foreignClass.id,
      answers: { create: pair(foreign.id, math.id, [0, 0]) } } })
    await prisma.submission.create({ data: { periodId: inactiveId, schoolId, classId: first.id,
      answers: { create: pair(b.id, math.id, [1, 0], inactive) } } })
    const user = await prisma.user.create({ data: { username: 'principal', password: '', role: 'PRINCIPAL', schoolId } })
    const root = await prisma.user.create({ data: { username: 'admin', password: '', role: 'ADMIN' } })
    principal = cookieName + '=' + signSession(user)
    admin = cookieName + '=' + signSession(root)
    teacher = cookieName + '=' + signSession({ id: a.id, role: 'TEACHER' })
  })

  function checkHidden(row: object, count: number) {
    expect(row).toHaveProperty('count', count)
    for (const key of ['mean', 'median', 'highest', 'lowest', 'sum', 'total', 'answers']) expect(row).not.toHaveProperty(key)
  }

  it('跨科汇总按卷去重，分科按答案折算百分制，班级按班科拆行', async () => {
    const data = await principalStatistics(schoolId, periodId)
    expect(data.school).toEqual({ name: '甲校', count: 4, mean: 80, participating: 2, classes: 3, teachers: 2 })
    const a = data.teachers.find(t => t.name === '甲老师')!
    expect(a.all).toMatchObject({ count: 4, mean: 68, median: 55, highest: 100, lowest: 30 })
    expect(a.all.classes).toHaveLength(3)
    expect(a.all.classes.filter(c => c.grade === '二年级').map(c => c.subject)).toEqual(['数学', '语文'])
    expect(a.all.classes[0]).toMatchObject({ count: 3, mean: 46.7, median: 35, highest: 75, lowest: 30 })
    expect(a.all.questions.map(q => [q.count, q.mean])).toEqual([[4, 76], [4, 60]])
    const [math, chinese] = a.subjects
    expect(math).toMatchObject({ subjectId: mathId, count: 4, mean: 60, median: 55, highest: 100, lowest: 30 })
    expect(math.questions.map(q => [q.count, q.mean])).toEqual([[4, 70], [4, 50]])
    checkHidden(chinese, 1)
    for (const r of [...chinese.classes, ...chinese.questions]) checkHidden(r, 1)
    expect(data.teachers.map(t => t.name)).toEqual(['乙老师', '甲老师'])
    expect(await adminOverview(periodId)).toEqual({ schools: 2, count: 5, filled: 2, slots: 8 })
  })

  it('学科列表与同科详情一致，年级与学科联动影响概况、比较、题目和零份任课', async () => {
    const get = async (query: string): Promise<PrincipalStatistics> =>
      (await (await principalStats(req(principal, query), ctx)).json()).data
    for (const subjectId of [mathId, chineseId]) {
      const data = await get('?subjectId=' + subjectId)
      expect(data.subjects.map(s => s.id)).toEqual([subjectId])
      const a = data.teachers.find(t => t.name === '甲老师')!
      const detail = a.subjects.find(s => s.subjectId === subjectId)!
      expect([a.count, a.mean, a.median]).toEqual([detail.count, detail.mean, detail.median])
      expect(a.subjects).toHaveLength(2)
      expect(a.all.mean).toBe(68)
    }
    const rows = await get('?grade=一年级&subjectId=' + mathId)
    expect(rows.school).toMatchObject({ count: 3, mean: 46.7, participating: 1, classes: 1, teachers: 1 })
    expect(rows.gradeSubjects).toEqual([{ grade: '一年级', subjectId: mathId, subject: '数学', count: 3, mean: 46.7 }])
    expect(rows.grades).toEqual([{ name: '一年级', count: 3, mean: 46.7 }])
    expect(rows.questions.map(q => q.mean)).toEqual([60, 33.3])
    const empty = await get('?grade=三年级&subjectId=' + mathId)
    checkHidden(empty.school, 0)
    checkHidden(empty.teachers[0].all.classes[0], 0)
    const one = await get('?grade=二年级')
    expect(one.teachers).toHaveLength(1)
    for (const row of [one.school, ...one.grades, ...one.questions, ...one.subjects, ...one.gradeSubjects, one.teachers[0]]) checkHidden(row, 1)
  })

  it('老师班级矩阵按学科聚合，跨科按卷去重；较全部取本学科的同题，少于三份的题格只返回份数', async () => {
    const base = await prisma.submission.findFirstOrThrow({ where: { schoolId, periodId, class: { grade: '二年级' } },
      include: { answers: { orderBy: [{ subjectId: 'asc' }, { questionId: 'asc' }] } } })
    const added: number[] = []
    try {
      // 同班同一位老师教两科。第 3 份只答每科第 1 题，第 2 题即使合科也只有两份。
      for (const scores of [[1, 0, 4, 2], [0, null, 3, null]]) {
        const paper = await prisma.submission.create({ data: { schoolId, periodId, classId: base.classId,
          answers: { create: base.answers.flatMap(({ teacherId, subjectId, questionId, maxScore }, index) => {
            const score = scores[index]
            return score === null ? [] : [{ teacherId, subjectId, questionId, maxScore, score }]
          }) },
        } })
        added.push(paper.id)
      }
      const response = await principalStats(req(principal, '?subjectId=' + mathId), ctx)
      expect(response.status).toBe(200)
      const { data }: { data: PrincipalStatistics } = await response.json()
      const a = data.teachers.find(t => t.name === '甲老师')!
      const [math, chinese] = a.subjects
      expect(a.all.groups.map(c => c.grade)).toEqual(['一年级', '二年级'])
      expect(a.all.groups[1]).toMatchObject({ count: 3, mean: 61, median: 37.5, highest: 100, lowest: 30 })
      for (const [scope, expected] of [[math, 40], [chinese, 80], [a.all, 60]] as const) {
        expect(scope.classQuestions[base.classId]).toEqual([{ count: 3, mean: expected }, { count: 2 }])
      }
      expect(math.questions[0].mean).toBe(50)
      const rows = teacherQuestionRows(math, base.classId)
      expect(rows[0]).toMatchObject({ score: { count: 3, mean: 40 }, delta: -10 })
      expect(rows[1].delta).toBeUndefined()
      expect(teacherQuestionRows(a.all, base.classId)[0].delta).toBe(0)
      const b = data.teachers.find(t => t.name === '乙老师')!
      const empty = b.all.groups.find(c => c.grade === '三年级')!
      checkHidden(empty, 0)
      expect(b.all.classQuestions[empty.id]).toEqual([{ count: 0 }, { count: 0 }])
    } finally {
      await prisma.submission.deleteMany({ where: { id: { in: added } } })
    }
  })

  it('默认进行期、显式选择、跨校请求及教师访问限制', async () => {
    const response = await principalStats(req(principal), ctx)
    expect(response.status).toBe(200)
    const json = await response.json()
    expect(json.period.id).toBe(periodId)
    expect(JSON.stringify(json)).not.toMatch(/外校老师|七年级|乙校|submissionId|attemptId|phone/)
    for (const route of [principalStats, principalExport]) {
      expect((await route(req(principal, '?schoolId=' + otherId), ctx)).status).toBe(400)
      expect((await route(req(admin), ctx)).status).toBe(403)
    }
    for (const route of [adminStats, adminExport]) expect((await route(req(principal), ctx)).status).toBe(403)
    for (const route of [principalStats, principalPeriods, principalExport, adminStats, adminExport]) {
      expect((await route(req(teacher), ctx)).status).toBe(403)
      expect((await route(req(''), ctx)).status).toBe(401)
    }
    const another = await (await principalStats(req(principal, '?periodId=' + inactiveId), ctx)).json()
    checkHidden(another.data.school, 1)
    expect((await adminStats(req(admin, '?periodId=9999'), ctx)).status).toBe(404)
  })

  it('正好两份时学校、教师、学科、班级和题目均隐藏分数', async () => {
    const original = await prisma.submission.findFirstOrThrow({ where: { periodId: inactiveId }, include: { answers: true } })
    const added = await prisma.submission.create({ data: {
      periodId: inactiveId, schoolId, classId: original.classId,
      answers: { create: original.answers.map(({ teacherId, subjectId, questionId, score, maxScore }) =>
        ({ teacherId, subjectId, questionId, score, maxScore })) },
    } })
    try {
      const data = await principalStatistics(schoolId, inactiveId)
      const b = data.teachers.find(t => t.name === '乙老师')!
      for (const row of [data.school, b, b.all.classes.find(c => c.count > 0)!, b.subjects[0], ...b.all.questions]) checkHidden(row, 2)
    } finally { await prisma.submission.delete({ where: { id: added.id } }) }
  })

  function checkAdminPayload(value: unknown) {
    if (typeof value === 'string') {
      expect(value).not.toMatch(/甲老师|乙老师|外校老师/)
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        expect(key).not.toMatch(/teacher|staff|老师|教师|submissionId|attemptId|phone|median|highest|lowest|sum|total/i)
        checkAdminPayload(child)
      }
    }
  }

  it('管理员各层级只按样本量隐藏分数，不含老师维度', async () => {
    const get = async (query = '') => {
      const response = await adminStats(req(admin, query), ctx)
      expect(response.status).toBe(200)
      const json = await response.json()
      checkAdminPayload(json)
      return json.data as AdminStatistics
    }
    // 只按份数判断：少于 3 份没有分数，3 份及以上有分数（只涉及一位老师也显示）
    const byCount = (row: { count: number, mean?: number }) => {
      if (row.count < 3) checkHidden(row, row.count)
      else expect(row.mean).toBeTypeOf('number')
    }
    const district = await get()
    if (district.kind !== 'district') throw Error('应为全区')
    expect(district.overview).toMatchObject({ count: 5, classes: 4, participating: 3, mean: 71.1 })
    const school = district.schools.find(s => s.id === schoolId)!
    expect(school).toMatchObject({ count: 4, mean: 80, classes: 3, participating: 2 })
    expect(school.subjects[0].count).toBe(4)
    expect(school.subjects[0].mean).toBeTypeOf('number')
    expect(school.subjects[1]).toMatchObject({ count: 4, mean: 100 })
    checkHidden(district.schools.find(s => s.id === otherId)!, 1)
    const local = await get('?schoolId=' + schoolId)
    if (local.kind !== 'school') throw Error('应为单校')
    expect(local.classes[0]).toMatchObject({ grade: '一年级', mean: 73.3, count: 3 })
    checkHidden(local.classes[1], 1)
    for (const row of [...local.classes, ...local.subjects, ...local.grades, ...local.gradeSubjects, ...local.questions]) byCount(row)
    for (const target of ['', '&schoolId=' + schoolId]) {
      const filtered = await get('?grade=一年级&subjectId=' + mathId + target)
      byCount(filtered.overview)
      filtered.questions.forEach(byCount)
      if (filtered.kind === 'school') {
        for (const row of [...filtered.classes, ...filtered.subjects, ...filtered.grades, ...filtered.gradeSubjects]) byCount(row)
      } else {
        const found = filtered.schools.find(s => s.id === schoolId)!
        byCount(found)
        for (const row of [...found.subjects, ...found.questions]) byCount(row)
      }
    }
    for (const route of [principalStats, adminStats]) {
      for (const query of ['?subjectId=abc', '?grade=', '?subjectId=1&subjectId=2']) {
        expect((await route(req(route === principalStats ? principal : admin, query), ctx)).status).toBe(400)
      }
    }
    expect((await adminStats(req(admin, '?schoolId=invalid'), ctx)).status).toBe(400)
    expect((await adminStats(req(admin, '?schoolId=9999'), ctx)).status).toBe(404)
  })

  it('校长 Excel 拆分班科，按当前筛选逐行核对四个表、空分数及学校边界', async () => {
    for (const query of ['', '?grade=一年级&subjectId=' + mathId]) {
      const request = req(principal, query)
      const response = await principalExport(request, ctx)
      expect(response.status).toBe(200)
      const book = new ExcelJS.Workbook()
      await book.xlsx.load(await response.arrayBuffer())
      const { data }: { data: PrincipalStatistics } = await (await principalStats(request, ctx)).json()
      const visible = data.subjects.map(s => s.id)
      const rows = [
        data.teachers.map(t => [t.name, t.subjects.filter(s => visible.includes(s.subjectId)).map(s => s.name).join('、'), t.count, t.mean, t.median]),
        data.teachers.flatMap(t => t.all.classes.filter(c => visible.includes(c.subjectId)).map(c => [t.name, c.grade, c.name, c.subject, c.count, c.mean, c.median, c.highest, c.lowest])),
        data.teachers.flatMap(t => t.subjects.filter(s => visible.includes(s.subjectId)).flatMap(s =>
          s.classes.flatMap(c => s.questions.map((q, i) => {
            const score = s.classQuestions[c.id][i]
            return [t.name, c.grade, c.name, s.name, q.order, q.content, score.count, score.mean]
          })))),
        data.gradeSubjects.map(s => [s.subject, s.grade, s.count, s.mean]),
      ]
      expect(book.worksheets).toHaveLength(4)
      expect(book.worksheets[2].name).toBe('老师 × 班级 × 题目')
      expect(book.worksheets[1].getCell('D1').value).toBe('学科')
      rows.forEach((sheetRows, index) => {
        const sheet = book.worksheets[index]
        expect(sheet.rowCount).toBe(1 + sheetRows.length)
        sheetRows.forEach((r, i) => r.forEach((v, j) => expect(sheet.getCell(i + 2, j + 1).value).toBe(v ?? null)))
      })
    }
  })

  it('管理员 Excel 同区校范围、各题及班级格与 API 对齐，单师分数留空', async () => {
    for (const query of ['', '?schoolId=' + schoolId, '?schoolId=' + schoolId + '&subjectId=' + mathId + '&grade=一年级']) {
      const request = req(admin, query)
      const response = await adminExport(request, ctx)
      expect(response.status).toBe(200)
      const book = new ExcelJS.Workbook()
      await book.xlsx.load(await response.arrayBuffer())
      expect(JSON.stringify(book.worksheets.map(ws => ws.getSheetValues()))).not.toMatch(/甲老师|乙老师|外校老师|teacherId/)
      const { data }: { data: AdminStatistics } = await (await adminStats(request, ctx)).json()
      function check(sheetName: string, rows: (string | number | undefined)[][]) {
        const sheet = book.getWorksheet(sheetName)!
        expect(sheet.rowCount).toBe(rows.length + 1)
        rows.forEach((row, i) => row.forEach((v, j) => expect(sheet.getCell(i + 2, j + 1).value).toBe(v ?? null)))
      }
      const o = data.overview
      check('各题得分', data.questions.map(q => [q.content, q.count, q.mean]))
      if (data.kind === 'district') {
        check('全区概况', [[o.count, o.participating, o.classes, o.mean]])
        check('各校概况', data.schools.map(s => [s.name, s.count, s.participating, s.classes, s.mean]))
        check('各校学科', data.schools.flatMap(s => s.subjects.map(sub => [s.name, sub.name, sub.count, sub.mean])))
        check('各校各题', data.schools.flatMap(s => s.questions.map(q => [s.name, q.content, q.count, q.mean])))
      } else {
        check('学校概况', [[data.school.name, o.count, o.participating, o.classes, o.mean]])
        check('各班整体得分', data.classes.map(c => [c.grade, c.name, c.count, c.mean]))
        check('各年级', data.grades.map(g => [g.name, g.count, g.mean]))
        check('各学科', data.subjects.map(s => [s.name, s.count, s.mean]))
        check('年级与学科', data.gradeSubjects.map(s => [s.grade, s.subject, s.count, s.mean]))
      }
    }
  })

  it('无进行中调研期可手选，默认页面和接口不会误用已结束期', async () => {
    await prisma.period.update({ where: { id: periodId }, data: { isActive: false } })
    try {
      expect((await reportingPeriods()).period).toBe(null)
      expect(await (await principalStats(req(principal), ctx)).json()).toEqual({ period: null, data: null })
      expect((await principalExport(req(principal), ctx)).status).toBe(400)
    } finally { await prisma.period.update({ where: { id: periodId }, data: { isActive: true } }) }
  })
})
