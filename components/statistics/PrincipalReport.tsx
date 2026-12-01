'use client'

import { useEffect, useRef, useState } from 'react'
import { legacyNotice } from '@/lib/statistics-score'
import type { PrincipalStatistics } from '@/lib/statistics'
import { Table, cell, numCell, selectStyle } from './shared'
import { box, heading, muted, ScoreValue, compareValues } from './ReportViews'
import TeacherDetail from './TeacherDetail'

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
    <section className={box + ' flex h-[max(32rem,calc(100dvh-5.5rem))] flex-col'}><div className={heading}>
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
    <section aria-label="教师详情" className={box + ' hidden h-[max(32rem,calc(100dvh-5.5rem))] flex-col xl:flex'}>
      {teacher ? <TeacherDetail key={detailKey} teacher={teacher} subjectId={subjectId} /> : <p className="p-4 text-sm text-slate-500">选择教师后可查看详情</p>}</section>
    <dialog ref={dialog} onClose={() => setDrawerOpen(false)} aria-label="教师详情" className="fixed inset-y-0 right-0 left-auto m-0 ml-auto h-dvh max-h-dvh w-full max-w-xl flex-col bg-white shadow-xl open:flex backdrop:bg-slate-900/35"
      onClick={e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) e.currentTarget.close() }}>
      {drawerOpen && teacher && <TeacherDetail key={detailKey} teacher={teacher} subjectId={subjectId} close={() => dialog.current?.close()} />}</dialog>
  </div>
}
