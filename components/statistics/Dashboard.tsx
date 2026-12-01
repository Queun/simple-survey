'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BarChart3, ClipboardList, Layers3, Users } from 'lucide-react'
import type { AdminStatistics, PrincipalStatistics, ReportingPeriods } from '@/lib/statistics'
import PrincipalReport from './PrincipalReport'
import AdminReport from './AdminReport'
import { Comparison, ScoreValue, type Filters } from './ReportViews'
import { linkStyle, selectStyle } from './shared'

type Report = PrincipalStatistics | AdminStatistics
function queryString(filters: Filters) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value !== undefined) params.set(key, String(value))
  return params.toString()
}

function Summary({ data }: { data: Report }) {
  const row = data.kind === 'principal' ? data.school : data.overview
  let extra: [string, string]
  switch (data.kind) {
    case 'principal': extra = ['参评教师', data.school.teachers + ' 人']; break
    case 'school': extra = ['参评学科', data.subjects.filter(s => s.count).length + ' 门']; break
    case 'district': extra = ['参与学校', data.schools.filter(s => s.count).length + ' / ' + data.schools.length + ' 所']; break
  }
  const cards: [string, ReactNode][] = [['当前均分', <ScoreValue key="mean" row={row} />], ['答卷份数', row.count + ' 份'],
    ['参与班级', row.participating + ' / ' + row.classes + ' 班'], extra]
  const icons = [BarChart3, ClipboardList, Layers3, Users]
  return <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">{cards.map(([label, value], i) => {
    const Icon = icons[i]
    return <div key={label} className={'flex min-h-20 items-center justify-between gap-2 rounded-xl border px-4 py-2 ' + (i ? 'bg-white' : 'border-blue-200 bg-blue-50')}>
      <div><dt className="text-xs text-slate-600">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{value}</dd></div>
      <Icon aria-hidden size={20} className="shrink-0 text-blue-600" /></div>
  })}</dl>
}

type Option = { id: number | string, name: string }
function Picker({ label, value, empty, options, select }: {
  label: string, value?: number | string, empty: string, options: Option[], select: (value: string) => void
}) {
  return <label className="flex min-w-0 items-center gap-1.5 text-sm font-medium"><span className="shrink-0">{label}</span>
    <select className={selectStyle + ' min-w-0 max-w-56 flex-1'} value={value ?? ''} onChange={e => select(e.target.value)}>
      <option disabled={label === '调研期'} value="">{empty}</option>{options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
}

export default function Dashboard({ role, initial, periods, filters }: {
  role: 'principal' | 'admin', initial: Report | null, periods: ReportingPeriods['periods'], filters: Filters
}) {
  const [report, setReport] = useState({ data: initial, filters })
  const [draft, setDraft] = useState(filters)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function load(next: Filters) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setDraft(next)
    setLoading(true)
    setError('')
    const query = queryString(next)
    try {
      const response = await fetch('/api/' + role + '/statistics?' + query, { signal: controller.signal, cache: 'no-store' })
      if (!response.ok) throw new Error()
      const { data } = await response.json() as { data: Report | null }
      if (controller.signal.aborted) return
      history.replaceState(history.state, '', location.pathname + (query ? '?' + query : ''))
      setReport({ data, filters: next })
    } catch {
      if (!controller.signal.aborted) {
        setDraft(report.filters)
        setError('筛选加载失败，请重试。')
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  const change = (patch: Partial<Filters>) => load({ ...draft, ...patch })
  const { data } = report
  const options = data?.options
  const scope = data?.kind === 'district' ? '全部学校' : data?.school.name
  return <section className="mx-auto max-w-[100rem] space-y-3 text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-baseline gap-3"><h1 className="text-2xl font-bold tracking-tight">教学评价看板</h1><span className="text-sm text-slate-600">{scope}</span></div>
      {data && <a className={linkStyle} href={'/api/' + role + '/export?' + queryString(report.filters)}>导出当前范围</a>}</header>
    <div className="sticky top-0 z-10 grid grid-cols-2 items-center gap-2 rounded-xl border bg-white px-3 py-2 shadow-sm sm:flex sm:flex-wrap">
      <Picker label="调研期" empty="选择调研期" value={draft.periodId} options={periods.map(p => ({ ...p, name: p.name + (p.current ? '（进行中）' : '') }))}
        select={v => change({ periodId: Number(v), subjectId: undefined })} />
      {role === 'admin' && <Picker label="学校" empty="全部学校" value={draft.schoolId} options={data && data.kind !== 'principal' ? data.options.schools : []}
        select={v => change({ schoolId: Number(v) || undefined, grade: undefined })} />}
      <Picker label="年级" empty="全部年级" options={options?.grades.map(name => ({ id: name, name })) ?? []}
        value={draft.grade} select={v => change({ grade: v || undefined })} />
      <Picker label="学科" empty="全部学科" options={options?.subjects ?? []} value={draft.subjectId} select={v => change({ subjectId: Number(v) || undefined })} />
      <button className={linkStyle + ' text-sm'} onClick={() => load({ periodId: periods.find(p => p.current)?.id ?? draft.periodId })}>重置筛选</button>
      <span role="status" className="min-h-4 text-xs text-slate-600 sm:w-24">{loading ? '更新中…' : error}</span>
    </div>
    {data ? <div className="space-y-3" aria-busy={loading}><Summary data={data} />
      {data.kind !== 'district' && <Comparison data={data} change={change} includeQuestions={data.kind === 'principal'} />}
      {data.kind === 'principal' ? <PrincipalReport data={data} scopeKey={queryString(report.filters)} subjectId={report.filters.subjectId} />
        : <AdminReport key={data.kind} data={data} change={change} subjectId={report.filters.subjectId} />}</div>
      : <p className="rounded-xl border bg-white p-6">当前没有进行中的调研期。</p>}
  </section>
}
