'use client'

import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Button } from './ui/button'

type Props = {
  title: string
  children: ReactNode
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function ConfirmDialog({ title, children, confirmLabel, destructive, onConfirm, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])

  async function submit() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await onConfirm()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : '操作失败，请重试')
      setPending(false)
      return
    }
    onClose()
  }

  return (
    <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      className="m-auto w-[calc(100%-2rem)] max-w-md space-y-4 rounded-lg border bg-white p-5 shadow-lg backdrop:bg-black/40"
      onCancel={e => { e.preventDefault(); if (!pending) onClose() }}>
      <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
      <div id={descriptionId} className="space-y-2 text-sm">{children}</div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>取消</Button>
        <Button type="button" variant={destructive ? 'destructive' : 'default'} disabled={pending} onClick={submit}>
          {pending ? '处理中…' : confirmLabel}
        </Button>
      </div>
    </dialog>
  )
}
