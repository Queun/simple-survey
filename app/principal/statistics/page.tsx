import Dashboard from '@/components/statistics/Dashboard'
import { pageScope, type ReportPageProps } from '@/lib/statistics-page'
import { principalStatistics } from '@/lib/statistics'

export default async function Page({ searchParams }: ReportPageProps) {
  const { periods, period, grade, subjectId, schoolId } = await pageScope('PRINCIPAL', await searchParams)
  const data = period && await principalStatistics(schoolId!, period.id, grade, subjectId)
  return <Dashboard role="principal" initial={data} periods={periods} filters={{ periodId: period?.id, grade, subjectId }} />
}
