'use client'

import { useTranslations } from 'next-intl'
import { useState, type ReactNode } from 'react'

import { ActionBar, ActionNotice } from '@/core/app-shell'
import type { Balance, CreditPool } from '@/core/billing/pools'
import { PaywallButton } from '@/core/billing/paywall/provider'
import { buttonVariants } from '@/core/ui/button'

import type { MatrixCta } from './matrix-cta'
import { PoolSheet } from './pool-sheet'

const mono = (chunks: ReactNode) => <span className="font-mono text-caption font-medium opacity-[.72]">{chunks}</span>
const b = (chunks: ReactNode) => <b className="font-medium text-foreground">{chunks}</b>

const PAGE = 'md:px-0 lg:sticky lg:bottom-0 lg:z-10 lg:mt-4 lg:bg-[linear-gradient(transparent,var(--background)_16px)] lg:pt-6 lg:pb-6'

// The batch's one primary (DESIGN §4.3, The One Primary Rule): Generate with the count and the
// total the grid shows, Get credits when no pool covers it (a batch never takes personal free
// credits, 2051), or a disabled label saying what is missing. One notice line above it at most.
// `inline`: pinned under the Batch create dialog's scrolling form instead of the page's bar.
// `balance`: the batch balance, for the one question which credits pay (an org member's shares).
type Props = { cta: MatrixCta; balance: Balance; max: number; error: string | null; onGenerate(pool: CreditPool): void; inline?: boolean }

export function MatrixAction({ cta, balance, max, error, onGenerate, inline = false }: Props) {
  const t = useTranslations('app.matrix')
  const notice = error ? <span role="alert">{error}</span>
    : cta.kind === 'generate' ? t.rich('noticeGenerate', { b })
    : cta.kind === 'get-credits' ? t.rich('noticeCredits', { b, count: cta.count, total: cta.total })
    : cta.kind === 'blocked' && cta.block === 'too-many' ? t.rich('noticeTooMany', { b, max })
    : null
  return (
    <ActionBar className={inline ? undefined : PAGE} inline={inline}>
      {notice ? <ActionNotice>{notice}</ActionNotice> : null}
      <Primary cta={cta} balance={balance} nested={inline} onGenerate={onGenerate} />
    </ActionBar>
  )
}

function Primary({ cta, balance, nested, onGenerate }: { cta: MatrixCta; balance: Balance; nested: boolean; onGenerate(pool: CreditPool): void }) {
  const t = useTranslations('app.matrix')
  const [asking, setAsking] = useState(false)
  if (cta.kind === 'get-credits') {
    return (
      <PaywallButton trigger="insufficient_credits" options={{ moment: 'credits', needed: cta.needed }} className={buttonVariants({ variant: 'cta-neutral', size: 'cta' })}>
        <span>{t.rich('getCredits', { mono, count: cta.needed })}</span>
      </PaywallButton>
    )
  }
  if (cta.kind === 'generate') {
    return (
      <>
        <button type="button" onClick={() => (cta.pools.length > 1 ? setAsking(true) : onGenerate(cta.pools[0]!))} className={buttonVariants({ variant: 'cta', size: 'cta' })}>
          <span>{t.rich('generate', { mono, count: cta.count, total: cta.total })}</span>
        </button>
        {asking ? (
          <PoolSheet open onOpenChange={setAsking} total={cta.total} balance={balance} nested={nested} onPick={(pool) => {
            setAsking(false)
            onGenerate(pool)
          }} />
        ) : null}
      </>
    )
  }
  return (
    <button type="button" disabled className={buttonVariants({ variant: 'glass', size: 'cta', className: 'w-full rounded-tile text-cta text-muted-foreground' })}>
      {t(cta.kind === 'checking' ? 'checking' : `block.${cta.block}`)}
    </button>
  )
}
