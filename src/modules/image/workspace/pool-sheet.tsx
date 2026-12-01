'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useState, type ReactNode } from 'react'

import { usePaywall } from '@/core/billing/paywall'
import type { Balance, CreditPool } from '@/core/billing/pools'
import { buttonVariants } from '@/core/ui/button'
import { cn } from '@/core/ui/cn'
import { ResponsiveSheet } from '@/core/ui/responsive-sheet'

import type { CtaState } from './cta-state'
import { monoCost, workspaceRich } from './workspace-rich'

// The part of the generate dialog that asks which credits pay (Owner 2026-11-29, ARCHITECTURE §6.1
// 「扣费规则」, DESIGN §4.3 step 6): both pools cover the run → two cards, neither picked in advance;
// one → a line on what it makes; none → Get credits. The workspace's dialog (generate-sheet.tsx)
// puts its resolution picker above it; the home bar and the poster editor use it on its own.
// credits: the run's state (its pools), what each pool holds, whether those are an org member's
// shares (§6.5) and whether a free work of this template stays private (posters).
export type SheetCredits = { state: CtaState; balance: Balance; orgOnly: boolean; privateOnly: boolean }

type SheetProps = {
  open: boolean
  onOpenChange(open: boolean): void
  description: string
  credits: SheetCredits
  nested: boolean
  onConfirm(pool: CreditPool): void
  // Shown above the credits (the workspace's phone tier picker).
  children?: ReactNode
}

export function PoolChoiceSheet({ open, onOpenChange, description, credits, nested, onConfirm, children }: SheetProps) {
  const t = useTranslations('app.generateDialog')
  const { state, balance, orgOnly, privateOnly } = credits
  const pools = state.kind === 'generate' ? state.pools : []
  const [picked, setPicked] = useState<CreditPool | null>(null)
  // A pick only stands while that pool still covers the run (a tier change can take it away).
  const chosen = pools.length === 1 ? pools[0]! : picked && pools.includes(picked) ? picked : null
  const footer = <GenerateFooter state={state} chosen={chosen} orgOnly={orgOnly} onConfirm={onConfirm} onClose={() => onOpenChange(false)} />
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={t('title')} description={description} nested={nested} footer={footer}>
      {children}
      <PoolSection pools={pools} picked={picked} onPick={setPicked} balance={balance} orgOnly={orgOnly} privateOnly={privateOnly} />
    </ResponsiveSheet>
  )
}

type PoolProps = { pools: CreditPool[]; picked: CreditPool | null; onPick(pool: CreditPool): void; balance: Balance; orgOnly: boolean; privateOnly: boolean }

// Both pools cover the run: two cards, neither picked. One: a line saying what it makes (none when
// paid). None: nothing here, the footer says what to do.
function PoolSection({ pools, picked, onPick, balance, orgOnly, privateOnly }: PoolProps) {
  const t = useTranslations('app.generateDialog')
  const format = useFormatter()
  if (pools.length === 1 && pools[0] === 'free') {
    return <p role="status" className="pt-4 text-caption text-muted-foreground">{t(orgOnly ? 'onlyOrgPromo' : privateOnly ? 'onlyFreePrivate' : 'onlyFree')}</p>
  }
  if (pools.length < 2) return null
  const cards: { pool: CreditPool; name: string; note: string }[] = [
    { pool: 'paid', name: t(orgOnly ? 'orgPaid' : 'paid'), note: t('paidNote') },
    { pool: 'free', name: t(orgOnly ? 'orgPromo' : 'free'), note: t(orgOnly ? 'orgPromoNote' : privateOnly ? 'freeNotePrivate' : 'freeNote') },
  ]
  return (
    <section aria-labelledby="gen-pool-h" className="pt-5">
      <h3 id="gen-pool-h" className="mb-3 text-label font-semibold">{t('pool')}</h3>
      <div role="radiogroup" aria-labelledby="gen-pool-h" className="grid gap-2">
        {cards.map((card) => (
          <label key={card.pool} className="relative cursor-pointer">
            <input type="radio" name="pool" value={card.pool} checked={picked === card.pool} onChange={() => onPick(card.pool)} className="peer sr-only" />
            <span className={cn('grid gap-1 rounded-control p-4 transition-[box-shadow,background] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring', picked === card.pool ? 'chosen' : 'hairline bg-card')}>
              <span className="flex items-baseline justify-between gap-3 text-body font-semibold">
                {card.name}
                <span className="font-mono text-caption font-normal text-muted-foreground">{t('left', { count: format.number(balance[card.pool]) })}</span>
              </span>
              <span className="text-caption text-muted-foreground">{card.note}</span>
            </span>
          </label>
        ))}
      </div>
    </section>
  )
}

const HOLD_LABELS = { wait: 'wait', 'need-photo': 'needPhoto', uploading: 'uploadingCta', 'need-copy': 'needCopy', 'need-size': 'pickSize', 'no-options': 'noOptions', checking: 'checkingCta' } as const


type FooterProps = { state: CtaState; chosen: CreditPool | null; orgOnly: boolean; onConfirm(pool: CreditPool): void; onClose(): void }

export function GenerateFooter({ state, chosen, orgOnly, onConfirm, onClose }: FooterProps) {
  const t = useTranslations('app')
  const paywall = usePaywall()
  const wrap = (child: ReactNode) => <div className="border-t border-border px-4 pt-3 pb-[max(12px,var(--sab))] md:px-6 md:pb-5">{child}</div>
  if (state.kind === 'get-credits' && orgOnly) {
    return wrap(<p role="status" className="text-caption text-muted-foreground">{t('workspace.orgNeedsCredits')}</p>)
  }
  if (state.kind === 'get-credits') {
    // The paywall opens under a nested sheet (it sits below z-120): close this one first.
    const needed = state.needed
    const getCredits = () => {
      onClose()
      paywall.open('insufficient_credits', { moment: 'credits', needed })
    }
    return wrap(
      <button type="button" onClick={getCredits} className={buttonVariants({ variant: 'cta-neutral', size: 'cta', className: 'w-full' })}>
        <span>{t.rich('workspace.getCreditsCta', { ...workspaceRich, count: needed })}</span>
      </button>,
    )
  }
  if (state.kind !== 'generate') {
    // Something else still stops the run (no photo yet, an upload, a text field, the limit): say so.
    const label = HOLD_LABELS[state.kind as keyof typeof HOLD_LABELS]
    return label ? wrap(<button type="button" disabled className={buttonVariants({ variant: 'glass', size: 'cta', className: 'w-full rounded-tile text-cta text-muted-foreground' })}>{t(`workspace.${label}`)}</button>) : null
  }
  return wrap(
    <>
      {chosen ? null : <p className="mb-2 text-center text-caption text-muted-foreground">{t('generateDialog.pickPool')}</p>}
      <button type="button" disabled={chosen === null} onClick={() => chosen && onConfirm(chosen)} className={buttonVariants({ variant: 'cta', size: 'cta', className: 'w-full' })}>
        <span>{t.rich('generateDialog.confirm', { cost: monoCost, count: state.cost })}</span>
      </button>
    </>,
  )
}
