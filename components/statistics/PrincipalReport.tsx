'use client'

import { useEffect, useRef, useState } from 'react'
import { legacyNotice } from '@/lib/statistics-score'
import type { PrincipalStatistics } from '@/lib/statistics'
import { Table, cell, numCell, numberText, selectStyle } from './shared'
import { box, heading, muted, tabStyle, ScoreValue, QuestionBars, compareValues } from './ReportViews'

type Teacher = PrincipalStatistics['teachers'][number]

function Detail({ teacher, subjectId, close }: { teacher: Teacher, subjectId?: number, close?: () => void }) {
  const [tab, setTab] = useState(subjectId)
  const subject = teacher.subjects.find(s => s.subjectId === tab)
  const row = subject ?? teacher.all
  const split = !subject && teacher.subjects.length > 1
  const values = row.classes.flatMap(c => c.mean ?? [])
  const max = Math.max(...values), min = Math.min(...values)
  return <><div className={heading}><div className="flex items-center gap-3">
    <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-blue-100 font-semibold text-blue-800">{teacher.name.slice(0, 1)}</span>
    <div><h2 className="font-semibold">{teacher.name}</h2><p className={muted}>教师评价详情</p></div></div>
    {close && <button className={tabStyle} onClick={close}>关闭</button>}</div>
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
      {teacher.subjects.length > 1 ? <div className="flex flex-wrap gap-1" aria-label="详情学科">
        {teacher.subjects.map(s => <button key={s.subjectId} aria-pressed={s.subjectId === tab} className={tabStyle}
          onClick={() => setTab(s.subjectId)}>{s.name}</button>)}
        <button aria-pressed={!subject} className={tabStyle} onClick={() => setTab(undefined)}>全部学科</button>
      </div> : <span className={muted}>{teacher.subjects[0]?.name ?? '暂无任课'}</span>}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg bg-slate-50 px-3 py-2 text-sm">
        <span>均分 <b className="text-blue-800"><ScoreValue row={row} /></b></span><span>{row.count} 份</span>
        {row.mean !== undefined && <><span>中位数 {numberText(row.median)}</span><span>最高 {numberText(row.highest)}</span><span>最低 {numberText(row.lowest)}</span></>}
      </div><h3 className="font-semibold">任教班级对比</h3>
      <Table headers={['班级', ...(split ? ['学科'] : []), '份数', '均分']} numeric={split ? [2, 3] : [1, 2]}>
        {row.classes.map(c => <tr key={c.id + '-' + c.subjectId}><td className={cell}>{c.grade} · {c.name}</td>
          {split && <td className={cell}>{c.subject}</td>}<td className={numCell}>{c.count}</td><td className={numCell}>
            {max !== min && (c.mean === max || c.mean === min) && <small className="mr-2 rounded bg-slate-100 px-1 text-slate-600">{c.mean === max ? '最高' : '最低'}</small>}
            <ScoreValue row={c} /></td></tr>)}</Table>
      <h3 className="font-semibold">各题得分</h3><QuestionBars questions={row.questions} />
    </div></>
}

export default function PrincipalReport({ data, subjectId, scopeKey }: { data: PrincipalStatistics, subjectId?: number, scopeKey: string }) {
  const [search, setSearch] = useState('')
  const [ascending, setAscending] = useState(false)
  const [selected, setSelected] = useState<number>()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const rows = data.teachers.filter(t => t.name.includes(search.trim())).sort((a, b) => compareValues(a.mean, b.mean, ascending))
  const teacher = rows.find(t => t.id === selected) ?? rows[0]
  useEffect(() => {
    const screen = window.matchMedia('(min-width: 1280px)')
    const resize = () => { if (screen.matches) dialog.current?.close() }
    screen.addEventListener('change', resize)
    return () => screen.removeEventListener('change', resize)
  }, [])
  function select(id: number) {
    setSelected(id)
    if (!window.matchMedia('(min-width: 1280px)').matches) {
      setDrawerOpen(true)
      dialog.current?.showModal()
    }
  }
  if (data.legacyOnly) return <p className={box + ' p-4 text-sm'}>{legacyNotice}</p>
  const detailKey = [teacher?.id, scopeKey].join('-')
  return <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,42fr)_minmax(0,58fr)]">
    <section className={box + ' flex h-[clamp(26rem,55vh,48rem)] flex-col'}><div className={heading}>
      <h2 className="font-semibold">教师列表 <small className={muted}>{rows.length} 人</small></h2>
      <span className={muted}>{data.options.subjects.find(s => s.id === subjectId)?.name ?? '全部学科'}均分</span></div>
      <div className="flex gap-2 p-3"><input aria-label="搜索教师姓名" type="search" placeholder="搜索教师姓名" value={search}
        onChange={e => setSearch(e.target.value)} className={selectStyle + ' min-w-0 flex-1'} />
        <select aria-label="教师排序" className={selectStyle} value={ascending ? 'asc' : 'desc'} onChange={e => setAscending(e.target.value === 'asc')}>
          <option value="desc">均分从高到低</option><option value="asc">均分从低到高</option></select></div>
      <div className="min-h-0 overflow-auto">{rows.length ? <Table headers={['教师', '学科', '份数', '均分']} numeric={[2, 3]}>
        {rows.map(t => <tr key={t.id} onClick={() => select(t.id)} className={teacher?.id === t.id ? 'cursor-pointer bg-blue-50' : 'cursor-pointer hover:bg-slate-50'}>
          <td className={cell}><button aria-pressed={teacher?.id === t.id} className="font-medium text-blue-800">{t.name}</button></td>
          <td className={cell}>{t.subjects.filter(s => !subjectId || subjectId === s.subjectId).map(s => s.name).join('、') || '—'}</td>
          <td className={numCell}>{t.count}</td><td className={numCell}><ScoreValue row={t} /></td></tr>)}</Table>
        : <p className="p-4 text-sm text-slate-500">没有匹配的教师</p>}</div></section>
    <section aria-label="教师详情" className={box + ' hidden h-[clamp(26rem,55vh,48rem)] flex-col xl:flex'}>
      {teacher ? <Detail key={detailKey} teacher={teacher} subjectId={subjectId} /> : <p className="p-4 text-sm text-slate-500">选择教师后可查看详情</p>}</section>
    <dialog ref={dialog} onClose={() => setDrawerOpen(false)} aria-label="教师详情" className="fixed inset-y-0 right-0 left-auto m-0 ml-auto h-dvh max-h-dvh w-full max-w-xl flex-col bg-white shadow-xl open:flex backdrop:bg-slate-900/35"
      onClick={e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) e.currentTarget.close() }}>
      {drawerOpen && teacher && <Detail key={detailKey} teacher={teacher} subjectId={subjectId} close={() => dialog.current?.close()} />}</dialog>
  </div>
}
