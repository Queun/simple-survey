import Link from 'next/link'
import type { ReactNode } from 'react'
import type { PrincipalStatistics, ReportingPeriods } from '@/lib/statistics'

export const numberText = (value?: number | null) => value == null ? '—' : value.toFixed(1)
export const linkStyle = 'font-medium text-blue-700 underline-offset-4 hover:underline focus-visible:underline'
export const selectStyle = 'min-h-10 rounded-md border bg-white px-3 text-sm'
export const buttonStyle = 'inline-flex min-h-10 items-center justify-center rounded-md bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800'
export const panel = 'space-y-4 rounded-xl border bg-white p-4 sm:p-6'

export function Title({ title, children }: { title: string, children?: ReactNode }) {
  return <header className="flex flex-wrap items-end justify-between gap-4">
    <h1 className="text-2xl font-bold tracking-tight">{title}</h1>{children}
  </header>
}

export function PeriodPicker({ periods, period, filters }: ReportingPeriods & { filters?: URLSearchParams }) {
  if (!periods.length) return <p>尚未创建调研期。</p>
  return <form method="get" className="flex max-w-full flex-wrap items-center gap-2">
    {filters && Array.from(filters.entries()).filter(([key]) => key !== 'periodId').map(([key, value]) =>
      <input key={key} type="hidden" name={key} value={value} />)}
    <label htmlFor="report-period" className="text-sm font-medium">调研期</label>
    <select id="report-period" name="periodId" defaultValue={period?.id ?? ''} required className={selectStyle + ' max-w-full'}>
      <option value="" disabled>选择调研期</option>
      {periods.map(p => <option key={p.id} value={p.id}>{p.name}{p.current ? '（进行中）' : ''}</option>)}
    </select>
    <button className={buttonStyle}>查看</button>
  </form>
}

export function Cards({ items }: { items: [string, string | number][] }) {
  return <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
    {items.map(([label, value]) => <div key={label} className="rounded-xl border bg-white p-4 sm:p-5">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="mt-2 text-2xl font-semibold sm:text-3xl tracking-tight text-slate-900 tabular-nums">{value}</dd>
    </div>)}
  </dl>
}

export function SchoolCards({ school }: { school: PrincipalStatistics['school'] }) {
  return <Cards items={[[ '本期提交份数', school.count ], ['参与班级 / 总班级', `${school.participating} / ${school.classes}`],
    ['全校均分', numberText(school.mean)], ['已登记老师', school.teachers]]} />
}

export function Table({ headers, children, numeric = [], sort }: { headers: string[], children: ReactNode, numeric?: number[],
  sort?: { column: number, ascending: boolean, change: (column: number) => void } }) {
  return <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm tabular-nums">
    <thead className="border-y bg-slate-50 text-slate-600"><tr>{headers.map((h, i) =>
      <th key={h} scope="col" aria-sort={sort?.column === i ? (sort.ascending ? 'ascending' : 'descending') : undefined} className={`whitespace-nowrap px-3 py-3 font-medium ${numeric.includes(i) ? 'text-right' : ''}`}>{sort
        ? <button onClick={() => sort.change(i)}>{h} {sort.column === i ? (sort.ascending ? '↑' : '↓') : '↕'}</button> : h}</th>)}</tr></thead>
    <tbody className="divide-y">{children}</tbody>
  </table></div>
}
export const cell = 'px-3 py-3'
export const numCell = cell + ' whitespace-nowrap text-right'

export function ExportPage({ role, selection }: { role: 'admin' | 'principal',
  selection: ReportingPeriods & { grade?: string, subjectId?: number, selectedSchoolId?: number } }) {
  const principal = role === 'principal'
  const filters = new URLSearchParams()
  if (selection.period) filters.set('periodId', String(selection.period.id))
  if (selection.grade) filters.set('grade', selection.grade)
  if (selection.subjectId) filters.set('subjectId', String(selection.subjectId))
  if (!principal && selection.selectedSchoolId) filters.set('schoolId', String(selection.selectedSchoolId))
  return <section className="max-w-5xl space-y-6">
    <Title title="数据导出"><PeriodPicker {...selection} filters={filters} /></Title>
    <div className={panel}>
      <h2 className="text-lg font-semibold">{selection.period?.name ?? '选择要导出的调研期'}</h2>
      <p>{principal ? '工作簿按学科和年级汇总。记录了任课老师的答案同时计入老师汇总与班级明细，旧版答卷可在班级和题目汇总中查看。' : selection.selectedSchoolId
        ? '工作簿包含本校概况、年级与学科、各班整体得分和各题得分。' : '工作簿包含全区及各校概况、各校学科和各题得分。'}</p>
      <p className="text-sm text-slate-600">受匿名保护的分数在 Excel 中留空。</p>
      {selection.period && <a className={buttonStyle} href={`/api/${role}/export?${filters}`}>下载 Excel</a>}
    </div>
    <Link className={linkStyle} href={`/${role}/statistics${filters.size ? '?' + filters : ''}`}>返回统计看板</Link>
  </section>
}
