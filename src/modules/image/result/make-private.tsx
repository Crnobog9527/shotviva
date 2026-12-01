'use client'

import { useTranslations } from 'next-intl'
import { useState, useTransition } from 'react'

import { buttonVariants } from '@/core/ui/button'
import { ResponsiveSheet } from '@/core/ui/responsive-sheet'

// The server action the page passes in (modules never import app/): makes the work private, or
// answers why not. 'free': a free work that is not unlocked stays public (FREE_WORK_PUBLIC).
export type MakePrivateFailure = 'free' | 'error'
export type MakePrivateAction = () => Promise<{ failed: MakePrivateFailure } | undefined>

// 「设为私密」 (Owner 2026-11-29, ARCHITECTURE §6.2「私密开关」): for a public work that is served clean
// (a paid work, or a free one unlocked with paid credits). One way only for now: the confirm sheet
// says it cannot be made public again. Once private it leaves the public gallery; the owner's own
// share links still show it. The page reloads so every view shows the work as private.
export function MakePrivate({ action, nested = false }: { action: MakePrivateAction; nested?: boolean }) {
  const t = useTranslations('app.result.makePrivate')
  const [open, setOpen] = useState(false)
  const [failed, setFailed] = useState<MakePrivateFailure | null>(null)
  const [pending, start] = useTransition()
  const confirm = () =>
    start(async () => {
      const result = await action()
      if (result) return setFailed(result.failed)
      window.location.reload()
    })
  const close = (next: boolean) => {
    if (pending) return
    setOpen(next)
    setFailed(null)
  }
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={buttonVariants({ variant: 'glass', size: 'touch', className: 'w-full' })}>
        {t('open')}
      </button>
      <ResponsiveSheet open={open} onOpenChange={close} title={t('title')} description={t('body')} nested={nested}>
        <p className="pt-2 text-caption text-muted-foreground">{t('oneWay')}</p>
        {failed ? (
          <p role="alert" className="mt-4 text-caption text-destructive">
            {t(`failed.${failed}`)}
          </p>
        ) : null}
        <button type="button" disabled={pending} onClick={confirm} className={buttonVariants({ variant: 'cta', size: 'cta', className: 'mt-6 w-full' })}>
          {t(pending ? 'saving' : 'confirm')}
        </button>
        <button type="button" disabled={pending} onClick={() => close(false)} className="mt-2 min-h-11 w-full text-label font-medium text-bone-dim">
          {t('cancel')}
        </button>
      </ResponsiveSheet>
    </>
  )
}
