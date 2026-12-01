import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { id, name } from './api'
import { RequestError } from './response'
import { classOrder } from './schools'

export const exclusionsForm = z.array(z.strictObject({ grade: name, subjectId: id }))
export type Exclusion = z.infer<typeof exclusionsForm>[number]
export const readExclusions = (db: Prisma.TransactionClient, schoolId: number) =>
  db.gradeSubjectExclusion.findMany({ where: { schoolId }, select: { grade: true, subjectId: true } })

export async function gradeSubjectSettings(db: Prisma.TransactionClient, schoolId: number) {
  const classes = await db.schoolClass.findMany({ where: { schoolId }, orderBy: classOrder, select: { grade: true } })
  const subjects = await db.subject.findMany({ orderBy: [{ order: 'asc' }, { id: 'asc' }], select: { id: true, name: true } })
  return { grades: [...new Set(classes.map(c => c.grade))], subjects, exclusions: await readExclusions(db, schoolId) }
}

export async function saveExclusions(tx: Prisma.TransactionClient, schoolId: number, exclusions: Exclusion[]) {
  if (exclusions.length) {
    const { grades, subjects } = await gradeSubjectSettings(tx, schoolId)
    const excluded = new Set(exclusions.map(e => JSON.stringify([e.grade, e.subjectId])))
    if (excluded.size !== exclusions.length || exclusions.some(e => !grades.includes(e.grade) || !subjects.some(s => s.id === e.subjectId))) {
      throw new RequestError('年级或学科不存在，或设置重复')
    }
    const slots = await tx.teachingAssignment.findMany({ where: { class: { schoolId } }, select: {
      subjectId: true, class: { select: { grade: true, name: true } },
      subject: { select: { name: true } }, teacher: { select: { name: true } },
    }, orderBy: [{ class: { gradeOrder: 'asc' } }, { class: { order: 'asc' } }, { subject: { order: 'asc' } }] })
    const conflicts = slots.filter(a => excluded.has(JSON.stringify([a.class.grade, a.subjectId])))
    if (conflicts.length) throw new RequestError('以下班级已有任课，无法取消开设：\n' +
      conflicts.map(a => a.class.grade + a.class.name + ' · ' + a.subject.name + ' · ' + a.teacher.name).join('\n'), 409)
  }
  await tx.gradeSubjectExclusion.deleteMany({ where: { schoolId } })
  if (exclusions.length) await tx.gradeSubjectExclusion.createMany({ data: exclusions.map(e => ({ schoolId, ...e })) })
}
