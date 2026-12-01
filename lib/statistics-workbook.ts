import ExcelJS from 'exceljs'
import { legacyNotice } from './statistics-score'
import type { AdminStatistics, PrincipalStatistics } from './statistics'

function sheet(book: ExcelJS.Workbook, title: string, headers: string[], rows: (string | number | undefined)[][]) {
  const ws = book.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = headers.map(header => ({ header, width: header === '学科' ? 36 : 20 }))
  ws.getRow(1).font = { bold: true }
  ws.addRows(rows)
  headers.forEach((header, i) => {
    if (['均分', '中位数', '最高分', '最低分'].includes(header)) ws.getColumn(i + 1).numFmt = '0.0'
  })
}

export function principalWorkbook(data: PrincipalStatistics) {
  const book = new ExcelJS.Workbook()
  const visibleSubjects = new Set(data.subjects.map(s => s.id))
  if (data.legacyOnly) {
    sheet(book, '教师统计说明', ['说明'], [[legacyNotice]])
    book.getWorksheet('教师统计说明')!.getColumn(1).width = 90
  } else {
    sheet(book, '老师汇总', ['姓名', '学科', '份数', '均分', '中位数'], data.teachers.map(t =>
      [t.name, t.subjects.filter(s => visibleSubjects.has(s.subjectId)).map(s => s.name).join('、'), t.count, t.mean, t.median]))
    sheet(book, '老师与班级明细', ['姓名', '年级', '班级', '学科', '份数', '均分', '中位数', '最高分', '最低分'], data.teachers.flatMap(t =>
      t.all.classes.filter(c => visibleSubjects.has(c.subjectId)).map(c => [t.name, c.grade, c.name, c.subject, c.count, c.mean, c.median, c.highest, c.lowest])))
    sheet(book, '老师 × 班级 × 题目', ['姓名', '年级', '班级', '学科', '题号', '题目', '份数', '均分'],
      data.teachers.flatMap(t => t.subjects.filter(s => visibleSubjects.has(s.subjectId)).flatMap(s =>
        s.classes.flatMap(c => s.questions.map((q, index) => {
          const score = s.classQuestions[c.id][index]
          return [t.name, c.grade, c.name, s.name, q.order, q.content, score.count, score.mean]
        })))))
    book.getWorksheet('老师 × 班级 × 题目')!.getColumn(6).width = 52
  }
  if (data.hasLegacyAnswers) {
    sheet(book, '学校概况', ['学校', '份数', '参与班级数', '总班级数', '均分'],
      [[data.school.name, data.school.count, data.school.participating, data.school.classes, data.school.mean]])
    sheet(book, '各年级', ['年级', '份数', '均分'], data.grades.map(g => [g.name, g.count, g.mean]))
    sheet(book, '各学科', ['学科', '份数', '均分'], data.subjects.map(s => [s.name, s.count, s.mean]))
    sheet(book, '各班整体得分', ['年级', '班级', '份数', '均分'], data.classes.map(c => [c.grade, c.name, c.count, c.mean]))
    sheet(book, '各题得分', ['题目', '份数', '均分'], data.questions.map(q => [q.content, q.count, q.mean]))
  }
  sheet(book, '学科与年级汇总', ['学科', '年级', '份数', '均分'], data.gradeSubjects.map(r =>
    [r.subject, r.grade, r.count, r.mean]))
  return book
}

export function adminWorkbook(data: AdminStatistics) {
  const book = new ExcelJS.Workbook()
  if (data.kind === 'district') {
    const { overview } = data
    sheet(book, '全区概况', ['份数', '参与班级数', '总班级数', '均分'],
      [[overview.count, overview.participating, overview.classes, overview.mean]])
    sheet(book, '各校概况', ['学校', '份数', '参与班级数', '总班级数', '均分'], data.schools.map(s =>
      [s.name, s.count, s.participating, s.classes, s.mean]))
    sheet(book, '各校学科', ['学校', '学科', '份数', '均分'], data.schools.flatMap(s =>
      s.subjects.map(sub => [s.name, sub.name, sub.count, sub.mean])))
    sheet(book, '各校各题', ['学校', '题目', '份数', '均分'], data.schools.flatMap(s =>
      s.questions.map(q => [s.name, q.content, q.count, q.mean])))
  } else {
    const { school, overview } = data
    sheet(book, '学校概况', ['学校', '份数', '参与班级数', '总班级数', '均分'],
      [[school.name, overview.count, overview.participating, overview.classes, overview.mean]])
    sheet(book, '各年级', ['年级', '份数', '均分'], data.grades.map(g => [g.name, g.count, g.mean]))
    sheet(book, '各学科', ['学科', '份数', '均分'], data.subjects.map(s => [s.name, s.count, s.mean]))
    sheet(book, '年级与学科', ['年级', '学科', '份数', '均分'], data.gradeSubjects.map(s => [s.grade, s.subject, s.count, s.mean]))
    sheet(book, '各班整体得分', ['年级', '班级', '份数', '均分'], data.classes.map(c => [c.grade, c.name, c.count, c.mean]))
  }
  sheet(book, '各题得分', ['题目', '份数', '均分'], data.questions.map(q => [q.content, q.count, q.mean]))
  return book
}

export async function downloadWorkbook(book: ExcelJS.Workbook, filename: string) {
  return new Response(new Uint8Array(await book.xlsx.writeBuffer()), { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${filename}.xlsx"`,
    'Cache-Control': 'private, no-store',
  } })
}
