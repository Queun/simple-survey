import { notFound } from 'next/navigation'
import { RequestError } from '@/lib/response'
import Dashboard from '@/components/statistics/Dashboard'
import { pageScope, type ReportPageProps } from '@/lib/statistics-page'
import { adminStatistics } from '@/lib/statistics'

export default async function Page({ searchParams }: ReportPageProps) {
  const { periods, period, grade, subjectId, selectedSchoolId: schoolId } = await pageScope('ADMIN', await searchParams)
  const filters = { periodId: period?.id, schoolId, grade, subjectId }
  const data = period && await adminStatistics(period.id, filters).catch(error => {
    if (error instanceof RequestError && error.status === 404) notFound()
    throw error
  })
  return <Dashboard role="admin" initial={data} periods={periods} filters={filters} />
}
