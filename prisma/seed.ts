import 'dotenv/config'
import { Prisma, PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { newRegistrationCode } from '../lib/registration-code'
import { makeClasses, stageGrades } from '../lib/classes'

const db = new PrismaClient()
const password = 'SchoolDemo2026'

// 演示用的老师姓名（虚构）
const teacherNames = [
  ['王丽娟', '陈志强', '李晓燕', '张伟', '刘芳', '杨建华', '赵敏', '黄海燕', '周涛', '吴静', '徐红梅', '孙磊'],
  ['马俊', '朱婷婷', '胡斌', '郭晓东', '林雪', '何鹏', '高丽', '罗明', '郑佳怡', '梁志远', '宋雨桐', '谢文杰'],
]

// 固定种子的伪随机数，保证每次重置后演示数据一样
let state = 20261201
function random() {
  state = (state * 1103515245 + 12345) % 2147483648
  return state / 2147483648
}
function gauss() {
  return Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random())
}

async function seedSubmissions(tx: Prisma.TransactionClient, periodId: number, questions: { id: number }[], scale: number[]) {
  const classes = await tx.schoolClass.findMany({ orderBy: { id: 'asc' }, include: { assignments: { orderBy: { subjectId: 'asc' } } } })
  for (const group of classes) {
    if (!group.assignments.length) continue
    // 每班 20 到 30 份，部分班级只有 1 到 2 份，用来演示“少于 3 份不显示得分”
    const count = group.id % 9 === 0 ? 1 + group.id % 2 : 20 + Math.floor(random() * 11)
    const classOffset = gauss() * 0.25
    for (let i = 0; i < count; i++) {
      const studentOffset = gauss() * 0.4
      const answers = group.assignments.flatMap(slot => questions.map((q, qi) => {
        // 每位老师有自己的水平，每道题、每个班略有差异
        const level = 3.2 + ((slot.teacherId * 37) % 15) / 10 + classOffset + studentOffset + ((qi + slot.teacherId) % 3 - 1) * 0.3
        const index = Math.max(0, Math.min(scale.length - 1, Math.round(level + gauss() * 0.5) - 1))
        return { teacherId: slot.teacherId, subjectId: slot.subjectId, questionId: q.id,
          score: scale[index], maxScore: scale[scale.length - 1] }
      }))
      await tx.submission.create({ data: { periodId, schoolId: group.schoolId, classId: group.id,
        answers: { createMany: { data: answers } } } })
    }
  }
}

async function seed() {
  const hash = await bcrypt.hash(password, 10)
  const period = await db.$transaction(async tx => {
    if (await tx.user.count() || await tx.school.count() || await tx.subject.count() || await tx.period.count()) {
      throw new Error('演示数据需要空库，请检查 DATABASE_URL')
    }
    await tx.user.create({ data: { username: 'admin', role: 'ADMIN', password: hash } })
    const subjects = []
    for (const [i, name] of ['语文', '数学', '英语', '科学', '道德与法治'].entries()) {
      subjects.push(await tx.subject.create({ data: { name, order: i + 1 } }))
    }
    for (const [index, stage] of (['PRIMARY', 'MIDDLE'] as const).entries()) {
      const counts = stage === 'PRIMARY' ? [4, 4, 3, 3, 3, 3] : [2, 2, 2]
      const grades = stageGrades[stage].map((name, i) => ({ name, classCount: counts[i] }))
      const school = await tx.school.create({
        data: {
          name: ['晨光小学', '明德初中'][index], code: ['CGXX', 'MDCZ'][index], stage,
          registrationCode: newRegistrationCode(), classes: { create: makeClasses(grades) },
          principals: { create: { username: `principal${index + 1}`, role: 'PRINCIPAL', password: hash } },
        },
        include: { classes: { orderBy: [{ gradeOrder: 'asc' }, { order: 'asc' }] } },
      })
      const excludedGrades = stage === 'PRIMARY' ? stageGrades.PRIMARY.slice(0, 2) : []
      const english = subjects.find(s => s.name === '英语')!
      await tx.gradeSubjectExclusion.createMany({ data: excludedGrades.map(grade => ({ schoolId: school.id, grade, subjectId: english.id })) })
      const teachers = []
      for (let i = 0; i < 12; i++) {
        teachers.push(await tx.teacher.create({ data: {
          schoolId: school.id, name: teacherNames[index][i], phone: `199000${index}${String(i + 1).padStart(4, '0')}`, source: 'IMPORT',
        } }))
      }
      // 两位主科教师分别兼教道法、科学，其余教师各任一科。
      const subjectTeams = [[0, 1, 2], [3, 4, 5], [6, 7], [8, 9, 3], [10, 11, 0]]
      for (const [i, group] of school.classes.entries()) {
        for (const [j, subject] of subjects.entries()) {
          const slot = i * subjects.length + j
          if (slot % 17 === 0 || (subject.id === english.id && excludedGrades.includes(group.grade))) continue
          await tx.teachingAssignment.create({ data: {
            classId: group.id, subjectId: subject.id, teacherId: teachers[subjectTeams[j][i % subjectTeams[j].length]].id,
          } })
        }
      }
    }
    const now = Date.now()
    const options = ['非常不同意', '不同意', '一般', '同意', '非常同意'].map((label, i) => ({ label, score: i + 1 }))
    const created = await tx.period.create({ data: {
      name: '2026 秋季学期学生评教', startDate: new Date(now - 86400000), endDate: new Date(now + 30 * 86400000),
      subjects: { create: subjects.map(s => ({ subjectId: s.id })) },
      questions: { create: [
        '老师上课讲得清楚，我能听懂。',
        '老师会用具体的例子解释难懂的内容。',
        '老师提问后，会留时间让我们自己想一想。',
        '老师鼓励我们说出不同的想法。',
        '当我们没听懂时，老师会换一种方法再讲一遍。',
        '老师布置的作业量合适。',
        '课后的练习能帮助我掌握课堂上学过的内容。',
        '老师批改作业后，我能知道具体要改进哪里。',
        '老师会给每位同学参与课堂活动的机会。',
        '遇到学习困难时，老师愿意耐心帮助我。',
        '即使我答错了，老师也会认真听我说完。',
        '一节课结束时，我知道这节课学到了什么。',
      ]
        .map((content, i) => ({ order: i + 1, content, options })) },
    }, include: { questions: { orderBy: { order: 'asc' }, select: { id: true } } } })
    if (process.env.SEED_SUBMISSIONS === '1') {
      await seedSubmissions(tx, created.id, created.questions, options.map(o => o.score))
    }
    return created
  }, { timeout: 30000 })
  console.log(`管理员 admin；校长 principal1、principal2。演示密码 ${password}`)
  console.log(`学生问卷 /survey/${period.id}`)
  const schools = await db.school.findMany({ select: { name: true, registrationCode: true }, orderBy: { id: 'asc' } })
  for (const school of schools) console.log(`${school.name}登记口令：${school.registrationCode}`)
}

seed().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => db.$disconnect())
