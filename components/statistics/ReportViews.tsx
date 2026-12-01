'use client'

import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import type { PrincipalStatistics } from '@/lib/statistics'
import { type Score } from '@/lib/statistics-score'
import { Table, cell, numCell, numberText } from './shared'

export const box = 'min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white'
export const heading = 'flex min-h-12 flex-wrap items-center justify-between gap-2 border-b px-4 py-2'
export const muted = 'text-xs text-slate-500'
export const tabStyle = 'rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 aria-pressed:bg-blue-50 aria-pressed:font-semibold aria-pressed:text-blue-800'
export type Filters = { periodId?: number, grade?: string, subjectId?: number, schoolId?: number }
export type Change = (patch: Partial<Filters>) => void

export function ScoreValue({ row }: { row: Score }) {
  if (row.mean !== undefined) return <span className="tabular-nums">{numberText(row.mean)}</span>
  return <span className="inline-flex flex-wrap items-baseline gap-1">— <small className="text-xs font-normal text-slate-500">
    样本不足</small></span>
}

export function ViewButtons({ views, current, change }: { views: string[], current: string, change: (view: string) => void }) {
  return <div className="flex flex-wrap gap-0.5">{views.map(v =>
    <button key={v} className={tabStyle} aria-pressed={v === current} onClick={() => change(v)}>{v}</button>)}</div>
}

type BarRow = Score & { name: string, id: number | string }
export function Bars({ rows, select }: { rows: BarRow[], select?: (row: BarRow) => void }) {
  if (!rows.length) return <p className={muted}>当前范围暂无数据</p>
  return <div className="space-y-1">{rows.map(r => {
    const contents = <><span className="text-left">{r.name}</span><span className="h-2 rounded bg-slate-100">
      {r.mean !== undefined && <span className="block h-full rounded bg-blue-500" style={{ width: r.mean + '%' }} />}</span>
      <span className="text-right font-medium"><ScoreValue row={r} /></span><small className="text-right text-slate-500">{r.count} 份</small></>
    const layout = 'grid w-full grid-cols-[minmax(6rem,1fr)_minmax(3rem,2fr)_auto_3.2rem] items-center gap-2 rounded py-1 text-sm'
    return select ? <button key={r.id} className={layout + ' hover:bg-blue-50'} onClick={() => select(r)}>{contents}</button>
      : <div key={r.id} className={layout}>{contents}</div>
  })}</div>
}

export function QuestionBars({ questions }: { questions: PrincipalStatistics['questions'] }) {
  return <Bars rows={questions.map(q => ({ ...q, name: q.content }))} />
}

type Charts = { hasLegacyAnswers?: boolean, classes?: (Score & { id: number, grade: string, name: string })[] } & Pick<PrincipalStatistics, 'grades' | 'gradeSubjects' | 'questions'> & { subjects: (Score & { id: number, name: string })[] }
export function Comparison({ data, change, includeQuestions }: { data: Charts, change: Change, includeQuestions: boolean }) {
  const [view, setView] = useState('学科均分')
  const [open, setOpen] = useState(true)
  const views = ['学科均分', '年级均分', '年级 × 学科', ...(data.hasLegacyAnswers ? ['班级均分'] : []), ...(includeQuestions ? ['各题得分'] : [])]
  let content: ReactNode
  if (view === '年级 × 学科') {
    content = <Table headers={['年级', ...data.subjects.map(s => s.name)]}>{data.grades.map(g =>
      <tr key={g.name}><th className={cell}><button onClick={() => change({ grade: g.name })}>{g.name}</button></th>
        {data.gradeSubjects.filter(s => s.grade === g.name).map(s => <td className={numCell} key={s.subjectId}>
          <button onClick={() => change({ grade: g.name, subjectId: s.subjectId })}><ScoreValue row={s} /> <small>· {s.count} 份</small></button>
        </td>)}</tr>)}</Table>
  } else if (view === '各题得分') content = <QuestionBars questions={data.questions} />
  else if (view === '班级均分' && data.hasLegacyAnswers) content = <Bars rows={(data.classes ?? []).map(c => ({ ...c, name: c.grade + c.name }))} />
  else if (view === '年级均分') content = <Bars rows={data.grades.map(g => ({ ...g, id: g.name }))} select={r => change({ grade: r.name })} />
  else content = <Bars rows={data.subjects} select={r => change({ subjectId: Number(r.id) })} />
  return <section className={box}><div className={heading}><div className="flex flex-wrap items-center gap-3">
    <h2 className="font-semibold">概览对比</h2><ViewButtons views={views} current={view} change={v => { setView(v); setOpen(true) }} /></div>
    <button aria-expanded={open} aria-controls="comparison-body" className="flex items-center gap-1 text-sm text-slate-600" onClick={() => setOpen(!open)}>
      {open ? '收起' : '展开'}<ChevronDown size={16} className={open ? 'rotate-180' : ''} /></button></div>
    <div id="comparison-body" hidden={!open} className="h-44 overflow-auto p-4">{content}</div></section>
}

export function compareValues(a: number | string | undefined, b: number | string | undefined, ascending: boolean) {
  if (a === undefined) return b === undefined ? 0 : 1
  if (b === undefined) return -1
  const order = typeof a === 'string' ? a.localeCompare(String(b), 'zh-CN') : Number(a) - Number(b)
  return ascending ? order : -order
}
