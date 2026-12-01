'use client'

import { useEffect, useState } from 'react'
import type { Exclusion } from '@/lib/grade-subjects'
import { Button } from './ui/button'
import { jsonOptions, message, readJson } from './teacher-data'

type Settings = { grades: string[], subjects: { id: number, name: string }[], exclusions: Exclusion[] }

export function useGradeSubjects(schoolId?: number) {
  const [settings, setSettings] = useState<Settings>()
  const [error, setError] = useState('')
  const url = '/api/management/schools/' + schoolId + '/grade-subjects'
  useEffect(() => {
    if (!schoolId) return
    let active = true
    readJson<Settings>(url).then(value => { if (active) setSettings(value) })
      .catch(e => { if (active) setError(message(e)) })
    return () => { active = false }
  }, [schoolId, url])
  return { settings, setSettings, error, url }
}

export function GradeSubjectFields({ settings, grades = settings.grades, onChange }: {
  settings: Settings, grades?: string[], onChange: (settings: Settings) => void,
}) {
  return <fieldset className="space-y-2">
    <legend className="font-semibold">年级学科设置</legend>
    <p className="text-sm text-slate-600">勾选各年级开设的学科。</p>
    {grades.map(grade => <div key={grade} className="flex flex-wrap items-center gap-3 border-t py-2 text-sm">
      <strong>{grade}</strong>{settings.subjects.map(s => {
        const matches = (e: Exclusion) => e.grade === grade && e.subjectId === s.id
        return <label key={s.id} className="flex items-center gap-1">
          <input type="checkbox" aria-label={grade + s.name} checked={!settings.exclusions.some(matches)}
            onChange={event => onChange({ ...settings, exclusions: event.target.checked
              ? settings.exclusions.filter(e => !matches(e)) : [...settings.exclusions, { grade, subjectId: s.id }] })} />{s.name}
        </label>
      })}
    </div>)}
  </fieldset>
}

export function PrincipalGradeSubjects({ schoolId, onSaved }: { schoolId: number, onSaved: () => Promise<void> }) {
  const { settings, setSettings, error, url } = useGradeSubjects(schoolId)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  async function save() {
    if (!settings) return
    setBusy(true)
    try {
      await readJson(url, jsonOptions('PUT', settings.exclusions))
      await onSaved()
      setNotice('年级学科设置已保存')
    } catch (e) { setNotice(message(e)) } finally { setBusy(false) }
  }
  return <div className="space-y-3 rounded-lg border bg-white p-4">
    {settings ? <fieldset disabled={busy}><GradeSubjectFields settings={settings} onChange={s => { setSettings(s); setNotice('') }} /></fieldset>
      : <p role="status">{error || '正在读取年级学科…'}</p>}
    <Button disabled={busy || !settings} onClick={save}>保存年级学科设置</Button>
    {notice && <p role="status" className="whitespace-pre-line text-sm">{notice}</p>}
  </div>
}
