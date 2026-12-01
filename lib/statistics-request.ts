import { z } from 'zod'
import { urlId } from './api'

export const schoolReportQuery = z.strictObject({
  periodId: urlId.optional(), grade: z.string().trim().min(1).optional(), subjectId: urlId.optional(),
})
export const reportQuery = schoolReportQuery.extend({ schoolId: urlId.optional() })
