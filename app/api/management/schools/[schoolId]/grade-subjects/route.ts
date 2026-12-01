import { body } from '@/lib/api'
import { exclusionsForm, gradeSubjectSettings, saveExclusions } from '@/lib/grade-subjects'
import { prisma } from '@/lib/prisma'
import { withSchool } from '@/lib/teacher-management'

export const GET = withSchool(async (_, schoolId) =>
  Response.json(await prisma.$transaction(tx => gradeSubjectSettings(tx, schoolId))))

export const PUT = withSchool(async (req, schoolId) => {
  const exclusions = await body(req, exclusionsForm)
  await prisma.$transaction(tx => saveExclusions(tx, schoolId, exclusions))
  return Response.json({ ok: true })
})
