'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useState } from 'react'

import { track } from '@/core/analytics/browser/client'
import { usePaywall } from '@/core/billing/paywall'
import { buttonVariants } from '@/core/ui/button'
import { ResponsiveSheet } from '@/core/ui/responsive-sheet'

import { markJobUnlocked } from '../generation/job-store'

// 解锁原图 (Owner 2026-11-29, ARCHITECTURE §6.2): next to every marked work its owner sees. The
// same picture, unlocked for the price it was made at, in paid credits, once: no new photo is
// made. Confirm first; short of paid credits the paywall opens (a company seat is told to ask its
// admin instead). Once unlocked the page reloads, and every copy is the clean original from then on.
type Props = { jobId: string; credits: number; mark: 'corner' | 'sample'; nested?: boolean }

type Failure = 'org' | 'unavailable' | 'error' | null

// POST /api/files/:id/unlock: done, the paywall (own paid credits short), or why not. A company
// seat short of the org's paid credits gets ORG_CREDITS_INSUFFICIENT, which buying would not fix.
async function requestUnlock(jobId: string): Promise<'done' | 'paywall' | Exclude<Failure, null>> {
  const response = await fetch(`/api/files/${jobId}/unlock`, { method: 'POST' }).catch(() => null)
  if (!response) return 'error'
  if (response.ok) return 'done'
  const body = (await response.json().catch(() => null)) as { message?: string } | null
  if (response.status === 403) return body?.message === 'UNLOCK_UNAVAILABLE' ? 'unavailable' : 'error'
  if (response.status !== 402) return 'error'
  return /ORG_/.test(body?.message ?? '') ? 'org' : 'paywall'
}

export function UnlockWork({ jobId, credits, mark, nested = false }: Props) {
  const t = useTranslations('app.result.unlock')
  const format = useFormatter()
  const paywall = usePaywall()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Failure>(null)
  const unlock = async () => {
    if (busy) return
    setBusy(true)
    setFailure(null)
    const outcome = await requestUnlock(jobId)
    setBusy(false)
    if (outcome === 'done') {
      markJobUnlocked(jobId)
      return window.location.reload()
    }
    if (outcome === 'paywall') {
      setOpen(false)
      paywall.open('insufficient_credits', { moment: 'credits', needed: credits })
      return
    }
    setFailure(outcome)
  }
  return (
    <div className="grid gap-1">
      <button type="button" onClick={() => { setFailure(null); setOpen(true); track('unlock_click', { mark }) }} className={buttonVariants({ variant: 'glass', size: 'touch', className: 'w-full' })}>
        {t('cta', { count: format.number(credits) })}
      </button>
      <p className="text-caption leading-[1.4] text-muted-foreground">{t('note')}</p>
      <ResponsiveSheet open={open} onOpenChange={setOpen} title={t('title')} description={t('body', { count: format.number(credits) })} nested={nested}
        footer={
          <div className="border-t border-border px-4 pt-3 pb-[max(12px,var(--sab))] md:px-6 md:pb-5">
            {failure ? <p role="alert" className="mb-2 text-caption text-destructive">{t(`failure.${failure}`)}</p> : null}
            <button type="button" disabled={busy} onClick={() => void unlock()} className={buttonVariants({ variant: 'cta', size: 'cta', className: 'w-full' })}>
              {t('confirm', { count: format.number(credits) })}
            </button>
          </div>
        }>
        <p className="pt-2 text-caption text-muted-foreground">{t('same')}</p>
      </ResponsiveSheet>
    </div>
  )
}
