import { withAuth } from '@/lib/auth'
import { body, param } from '@/lib/api'
import { exclusionsForm, saveExclusions } from '@/lib/grade-subjects'
import { schoolForm } from '@/lib/forms'
import { prisma } from '@/lib/prisma'
import { schoolSelect, syncClasses } from '@/lib/schools'

export const GET = withAuth('ADMIN', async (_, user, ctx) => Response.json(await prisma.school.findUniqueOrThrow({
  where: { id: await param(ctx, 'schoolId') }, select: schoolSelect,
})))

export const PUT = withAuth('ADMIN', async (req, user, ctx) => {
  const id = await param(ctx, 'schoolId')
  const { grades, exclusions, ...data } = await body(req, schoolForm.extend({ exclusions: exclusionsForm.optional() }))
  const school = await prisma.$transaction(async tx => {
    await tx.school.update({ where: { id }, data })
    await syncClasses(tx, id, grades)
    if (exclusions) await saveExclusions(tx, id, exclusions)
    else await tx.gradeSubjectExclusion.deleteMany({ where: { schoolId: id, grade: { notIn: grades.map(g => g.name) } } })
    return tx.school.findUniqueOrThrow({ where: { id }, select: schoolSelect })
  })
  return Response.json(school)
})

export const DELETE = withAuth('ADMIN', async (_, user, ctx) => {
  await prisma.school.delete({ where: { id: await param(ctx, 'schoolId') } })
  return Response.json({ ok: true })
})
