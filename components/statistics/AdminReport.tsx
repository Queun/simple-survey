'use client'

import { useState } from 'react'
import type { AdminStatistics } from '@/lib/statistics'
import { Table, cell, numCell, linkStyle } from './shared'
import { Bars, box, heading, compareValues, muted, QuestionBars, ScoreValue, ViewButtons, type Change } from './ReportViews'

type District = Extract<AdminStatistics, { kind: 'district' }>
function SchoolComparison({ data, change }: { data: District, change: Change }) {
  const [sort, setSort] = useState({ column: 3, ascending: false })
  const headers = ['学校', '份数', '参与班级 / 总班级', '均分', ...data.subjects.map(s => s.name)]
  const column = headers[sort.column] ? sort.column : 3
  function field(s: District['schools'][number]) {
    switch (column) {
      case 0: return s.name
      case 1: return s.count
      case 2: return s.classes ? s.participating / s.classes : undefined
      case 3: return s.mean
      default: return s.subjects[column - 4]?.mean
    }
  }
  const schools = [...data.schools].sort((a, b) => compareValues(field(a), field(b), sort.ascending))
  return <div className="space-y-3"><h3 className="font-semibold">学校均分</h3>
    <Bars rows={schools} select={s => change({ schoolId: Number(s.id) })} />
    <h3 className="font-semibold">各校对比表</h3><Table headers={headers} numeric={headers.slice(1).map((_, i) => i + 1)}
      sort={{ column, ascending: sort.ascending, change: i => setSort({ column: i, ascending: i === column ? !sort.ascending : i === 0 }) }}>
      {schools.map(s => <tr key={s.id}><th scope="row" className={cell}><button className={linkStyle} onClick={() => change({ schoolId: s.id })}>{s.name}</button></th>
        <td className={numCell}>{s.count}</td><td className={numCell}>{s.participating} / {s.classes}</td><td className={numCell}><ScoreValue row={s} /></td>
        {s.subjects.map(sub => <td className={numCell} key={sub.id}><ScoreValue row={sub} /> <small className={muted}>· {sub.count} 份</small></td>)}</tr>)}
    </Table></div>
}

export default function AdminReport({ data, change, subjectId }: { data: AdminStatistics, change: Change, subjectId?: number }) {
  const [questions, setQuestions] = useState(false)
  const district = data.kind === 'district'
  const views = [district ? '各校对比' : '各班整体得分', '各题得分']
  return <section className={box}><div className={heading}><h2 className="font-semibold">{district ? '校际统计' : '校内统计'}</h2>
    <ViewButtons views={views} current={views[Number(questions)]} change={v => setQuestions(v === '各题得分')} /></div>
    <div className="space-y-3 p-4">{questions ? <><QuestionBars questions={data.questions} />
      {district && <><h3 className="font-semibold">各校各题均分</h3><Table headers={['评价题目', ...data.schools.map(s => s.name)]}>
        {data.questions.map((q, i) => <tr key={q.id}><td className={cell}>{q.content}</td>
          {data.schools.map(s => <td key={s.id} className={numCell}><ScoreValue row={s.questions[i]} /> <small>· {s.questions[i].count} 份</small></td>)}</tr>)}</Table></>}</>
      : district ? <SchoolComparison data={data} change={change} /> : <Table headers={['班级', '学科范围', '份数', '均分']} numeric={[2, 3]}>
        {data.classes.map(c => <tr key={c.id}><td className={cell}>{c.grade} · {c.name}</td>
          <td className={cell}>{data.subjects.find(s => s.id === subjectId)?.name ?? '全部学科'}</td>
          <td className={numCell}>{c.count}</td><td className={numCell}><ScoreValue row={c} /></td></tr>)}</Table>}</div></section>
}
