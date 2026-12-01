'use client'

import { useRef, useState } from 'react'
import type { PrincipalStatistics } from '@/lib/statistics'
import { MIN_SUBMISSIONS, type Score } from '@/lib/statistics-score'
import { Table, cell, numCell, numberText, selectStyle } from './shared'
import { heading, muted, tabStyle, ViewButtons } from './ReportViews'

type Teacher = PrincipalStatistics['teachers'][number]
type Subject = Teacher['subjects'][number]
type ClassRow = Teacher['all']['groups'][number]
type QuestionScope = Pick<Subject, 'questions' | 'classQuestions'>
const classLabel = (group: ClassRow) => group.grade + ' · ' + group.name

export function teacherQuestionRows(scope: QuestionScope, classId?: number) {
  return scope.questions.map((question, index) => {
    const score = classId === undefined ? question : scope.classQuestions[classId][index]
    const delta = classId !== undefined && score.mean !== undefined && question.mean !== undefined
      ? Math.round((score.mean - question.mean) * 10) / 10 : undefined
    return { id: question.id, order: question.order, content: question.content, score, delta }
  })
}

function QuestionList({ scope, classId }: { scope: QuestionScope, classId?: number }) {
  const single = classId !== undefined
  return <table aria-label="各题得分" className="w-full table-fixed text-left text-sm tabular-nums">
    <thead className="border-y bg-slate-50 text-xs text-slate-600"><tr>
      <th className="w-9 py-2">题号</th><th>题干</th><th className="w-[15%]"><span className="sr-only">得分条</span></th>
      <th className="w-11 text-right">得分</th>{single && <th className="w-14 text-right" title="与这位老师当前学科全部班级的同题均分之差">较全部</th>}
      <th className="w-10 text-right">份数</th>
    </tr></thead><tbody className="divide-y">{teacherQuestionRows(scope, classId).map(q =>
      <tr key={q.id}><td className="py-2.5 text-slate-500">{q.order}</td><td className="truncate pr-2" title={q.content}>{q.content}</td>
        <td>{q.score.mean !== undefined && <div aria-hidden className="h-1.5 rounded bg-slate-100">
          <div className="h-full rounded bg-blue-500" style={{ width: q.score.mean + '%' }} /></div>}</td>
        <td className="text-right font-medium">{numberText(q.score.mean)}</td>
        {single && <td className={'text-right ' + (q.delta !== undefined && q.delta < 0 ? 'text-orange-700' : 'text-slate-600')}>
          {q.delta !== undefined && q.delta > 0 ? '+' : ''}{numberText(q.delta)}</td>}
        <td className="text-right">{q.score.count}</td></tr>)}</tbody>
  </table>
}

function heatStyle({ mean }: Score) {
  if (mean === undefined) return { backgroundColor: '#f1f5f9', color: '#475569' }
  const lightness = 96 - Math.max(0, Math.min(1, (mean - 70) / 30)) * 60
  return { backgroundColor: 'hsl(209 48% ' + lightness + '%)', color: lightness < 52 ? 'white' : '#13293c' }
}

function QuestionMatrix({ scope, groups, classId }: { scope: QuestionScope, groups: ClassRow[], classId?: number }) {
  return <><p className={muted + ' mb-2 flex flex-wrap items-center justify-end gap-1'}>低
    <span aria-hidden className="h-2 w-12 rounded bg-linear-to-r from-[#eff4fa] to-[#305e88]" />高 · 少于 {MIN_SUBMISSIONS} 份显示 —</p>
    <div className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="班级得分矩阵">
      <table className="w-full border-separate border-spacing-0 text-center text-xs tabular-nums" aria-label="题目与班级得分">
        <thead className="bg-slate-50"><tr><th className="sticky left-0 bg-slate-50 px-2 py-2 text-left">题目 / 班级</th>
          {groups.map(c => <th scope="col" key={c.id} className={'min-w-20 px-2 ' + (classId === c.id ? 'bg-blue-100 text-blue-900' : '')}>
            {classLabel(c)}<span className="block font-normal">{c.count} 份</span></th>)}</tr></thead>
        <tbody>{scope.questions.map((q, index) => <tr key={q.id}>
          <th scope="row" title={q.content} className="sticky left-0 max-w-36 truncate border-b bg-white px-2 py-2 text-left font-normal">{q.order} · {q.content}</th>
          {groups.map(c => {
            const score = scope.classQuestions[c.id][index]
            return <td key={c.id} className="border border-white px-2" style={heatStyle(score)}
              title={classLabel(c) + ' · ' + score.count + ' 份 · ' + numberText(score.mean)}>{numberText(score.mean)}</td>
          })}</tr>)}</tbody>
      </table>
    </div></>
}

function ClassComparison({ groups, classId, select }: { groups: ClassRow[], classId?: number, select: (id: number) => void }) {
  const values = groups.flatMap(c => c.mean ?? [])
  const max = Math.max(...values), min = Math.min(...values)
  return <Table headers={['班级', '份数', '均分']} numeric={[1, 2]}>{groups.map(c =>
    <tr key={c.id} className={'cursor-pointer ' + (classId === c.id ? 'bg-blue-50' : 'hover:bg-slate-50')} onClick={() => select(c.id)}>
      <td className={cell}><button aria-pressed={classId === c.id} className="font-medium text-blue-800">{classLabel(c)}</button></td>
      <td className={numCell}>{c.count}</td><td className={numCell}>
        {max !== min && (c.mean === max || c.mean === min) && <small className="mr-2 rounded bg-slate-100 px-1 text-slate-600">{c.mean === max ? '最高' : '最低'}</small>}
        {numberText(c.mean)}</td></tr>)}</Table>
}

export default function TeacherDetail({ teacher, subjectId, close }: { teacher: Teacher, subjectId?: number, close?: () => void }) {
  const [selectedSubject, setSubject] = useState<number | undefined>(subjectId ?? teacher.subjects[0]?.subjectId)
  const [classId, setClassId] = useState<number>()
  const [view, setView] = useState('各题得分')
  const [mode, setMode] = useState('列表')
  const classPicker = useRef<HTMLDivElement>(null)
  const subject = teacher.subjects.find(s => s.subjectId === selectedSubject)
  const scope = subject ?? teacher.all
  const groups = subject?.classes ?? teacher.all.groups
  const row = groups.find(c => c.id === classId) ?? scope
  const metrics = [['均分', numberText(row.mean)], ['份数', row.count], ['中位数', numberText(row.median)],
    ['最高', numberText(row.highest)], ['最低', numberText(row.lowest)]]
  function chooseClass(id?: number) {
    setClassId(id)
    setView('各题得分')
    setMode('列表')
  }
  function drillIntoClass(id: number) {
    chooseClass(id)
    classPicker.current?.querySelector<HTMLElement>('select, button[data-class="' + id + '"]')?.focus({ preventScroll: true })
  }

  return <><header className="max-h-[72%] shrink-0 overflow-y-auto border-b bg-white">
    <div className={heading}><div className="flex items-center gap-3">
      <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-blue-100 font-semibold text-blue-800">{teacher.name.slice(0, 1)}</span>
      <div><h2 className="font-semibold">{teacher.name}</h2><p className={muted}>教师评价详情 · {teacher.subjects.map(s => s.name).join('、') || '暂无任课'}</p></div></div>
      {close && <button className={tabStyle} onClick={close}>关闭</button>}</div>
    <div className="space-y-2 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {teacher.subjects.length > 1 && <div className="flex flex-wrap gap-1" role="group" aria-label="详情学科">
        {[...teacher.subjects.map(s => ({ id: s.subjectId, name: s.name })), { id: undefined, name: '全部学科' }].map(s =>
          <button key={s.id ?? 'all'} className={tabStyle} aria-pressed={s.id === selectedSubject} onClick={() => {
            setSubject(s.id)
            setClassId(undefined)
          }}>{s.name}</button>)}</div>}
      <div ref={classPicker} className="flex items-baseline gap-2" role="group" aria-label="班级">
        <span className={muted + ' shrink-0'}>班级</span>{groups.length > 6
          ? <select aria-label="班级" className={selectStyle} value={classId ?? ''} onChange={e => chooseClass(Number(e.target.value) || undefined)}>
            <option value="">全部班级</option>{groups.map(c => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}</select>
          : <div className="flex flex-wrap gap-1"><button className={tabStyle} aria-pressed={classId === undefined} onClick={() => chooseClass()}>全部班级</button>
            {groups.map(c => <button key={c.id} data-class={c.id} className={tabStyle} aria-pressed={classId === c.id}
              onClick={() => chooseClass(c.id)}>{classLabel(c)}</button>)}</div>}</div>
      </div>
      <dl className="grid grid-cols-5 rounded-lg bg-slate-50 py-1.5 text-center">{metrics.map(([label, value]) =>
        <div key={label}><dt className={muted}>{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}</dl>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-1 border-t px-2 py-1">
      <ViewButtons views={['各题得分', '班级对比']} current={view} change={setView} />
      {view === '各题得分' && <ViewButtons views={['列表', '矩阵']} current={mode} change={setMode} />}</div>
  </header><div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-3">
    {view === '班级对比' ? <ClassComparison groups={groups} classId={classId} select={drillIntoClass} />
      : mode === '矩阵' ? <QuestionMatrix scope={scope} groups={groups} classId={classId} />
      : <>{row.count < MIN_SUBMISSIONS && <p className={muted + ' mb-2'}>当前范围共 {row.count} 份答卷，少于 {MIN_SUBMISSIONS} 份时隐藏得分。</p>}
        <QuestionList scope={scope} classId={classId} /></>}
  </div></>
}
