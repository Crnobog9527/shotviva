'use client'
import { useState, useTransition } from 'react'
import { Button } from '@/core/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'
import { Input } from '@/core/ui/input'
import { PROMO_COPY as P } from '../promo-copy'
import { BATCH_COPY as B } from '../promo-batch-copy'
import type { BatchResult } from '../promo-batch'
import type { BatchAction, BatchMode, PromoRow } from './types'
import { n } from './row'

const sum = (rows: PromoRow[]) => rows.reduce((total, r) => total + r.total, 0)

function Body({ mode, rows }: { mode: BatchMode; rows: PromoRow[] }) {
  if (mode === 'confirm') return <>{B.confirmBody(rows.length, sum(rows))}</>
  const pending = rows.filter((r) => r.open)
  const granted = rows.filter((r) => r.voidable)
  return <>{B.voidBody(pending.length, sum(pending), granted.length, sum(granted))}</>
}

function Result({ result }: { result: BatchResult }) {
  if (!result.ok) return <p role="status" className="text-sm text-destructive">{result.message}</p>
  return (
    <div role="status" className="grid gap-2 text-sm">
      <p className="font-medium">{B.resultTitle(result.done, result.skipped, result.failed)}</p>
      <ul className="grid max-h-64 gap-1 overflow-y-auto">
        {result.lines.map((l) => (
          <li key={l.grant_id} className={l.outcome === 'failed' ? 'text-destructive' : l.outcome === 'skipped' ? 'text-muted-foreground' : undefined}>
            {B.outcome[l.outcome]} · {l.label} · {l.message}
          </li>
        ))}
      </ul>
    </div>
  )
}

type FooterProps = { mode: BatchMode | null; done: boolean; busy: boolean; onClose: () => void; onRun: () => void }

function Footer({ mode, done, busy, onClose, onRun }: FooterProps) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{done ? B.close : B.cancel}</Button>
      {!done && (
        <Button type="button" variant={mode === 'void' ? 'destructive' : 'default'} onClick={onRun} disabled={busy}>{busy ? B.running : B.run}</Button>
      )}
    </DialogFooter>
  )
}

type Props = { mode: BatchMode | null; rows: PromoRow[]; batch: BatchAction; onClose: (ran: boolean) => void }

// One click sends the whole selection once; the button stays disabled until the answer is back,
// and the server answers a repeat per sheet with "already" (no second grant or void).
export function BatchDialog({ mode, rows, batch, onClose }: Props) {
  const [reason, setReason] = useState('')
  const [result, setResult] = useState<BatchResult | null>(null)
  const [busy, start] = useTransition()
  const close = () => {
    onClose(result !== null)
    setResult(null)
    setReason('')
  }
  const run = () => {
    if (!mode) return
    if (mode === 'void' && !reason.trim()) return setResult({ ok: false, message: B.reasonMissing })
    start(async () => {
      try {
        setResult(await batch({ mode, items: rows.map((r) => ({ grant_id: r.id, fingerprint: r.fingerprint })), reason: reason.trim() || undefined }))
      } catch {
        setResult({ ok: false, message: P.answers.failed })
      }
    })
  }
  const done = result?.ok === true
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => { if (!open && !busy) close() }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{mode === 'confirm' ? B.confirmTitle(rows.length) : B.voidTitle(rows.length)}</DialogTitle>
          <DialogDescription>{mode && <Body mode={mode} rows={rows} />}</DialogDescription>
        </DialogHeader>
        <ul className="grid max-h-40 gap-1 overflow-y-auto text-sm">
          {rows.map((r) => <li key={r.id}>{r.org} · {r.period} · <span className="font-mono">{n(r.total)}</span></li>)}
        </ul>
        {mode === 'void' && !done && (
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} aria-label={B.reason} placeholder={B.reason} />
        )}
        {result && <Result result={result} />}
        <Footer mode={mode} done={done} busy={busy} onClose={close} onRun={run} />
      </DialogContent>
    </Dialog>
  )
}
