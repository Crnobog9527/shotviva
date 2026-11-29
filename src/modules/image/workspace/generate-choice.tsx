'use client'

import { useFormatter, useTranslations } from 'next-intl'
import { useRef, useState, type ReactNode } from 'react'

import { usePaywall } from '@/core/billing/paywall'
import type { CreditPool } from '@/core/billing/pools'
import { buttonVariants } from '@/core/ui/button'
import { cn } from '@/core/ui/cn'
import { ResponsiveSheet } from '@/core/ui/responsive-sheet'
import { useMediaQuery } from '@/core/ui/use-media-query'

import type { CatalogueTemplate } from '../catalogue/catalogue-template'
import { canAfford } from './cta-state'
import { ResolutionPicker } from './option-pickers'
import { templateOptions } from './output-choice'
import type { WorkspaceDraft } from './use-workspace-draft'

// The generate dialog (Owner 2026-11-29, DESIGN §4.3 step 6, ARCHITECTURE §6.1 「扣费规则」). One
// sheet, in this order: the resolution (phones only: the form leaves it out below md), the kind of
// credits (only when both pools cover the run, neither picked in advance), then Generate. On a
// desktop it opens only to ask which credits; when one pool covers the run the run starts at once
// with that pool sent as the choice.
// onStart: starts the run with the chosen pool. Called from the render the confirm happens in, so it
// sees the tier the user just picked in the sheet (never the draft of the moment Generate opened it).
type Options = { template: CatalogueTemplate; draft: WorkspaceDraft; nested?: boolean; onStart(pool: CreditPool): void }

export function useGenerateChoice({ template, draft, nested = false, onStart }: Options) {
  const phone = !useMediaQuery('(min-width: 768px)')
  const [open, setOpen] = useState(false)
  // Each opening starts with no pool picked (never picked in advance), and confirms once.
  const [opening, setOpening] = useState(0)
  const confirmed = useRef(false)
  const tiers = templateOptions(template).resolutions
  const pickTier = phone && tiers.length > 1
  const { state } = draft
  const balance = spendable(draft)
  // On a phone the tier is picked in the sheet, so Generate opens it whenever some tier is affordable.
  const count = state.kind === 'generate' || state.kind === 'get-credits' ? state.count : 1
  const someTier = tiers.some((tier) => canAfford(balance, (template.creditsCost[tier] ?? Infinity) * count))
  const request = () => {
    if (!pickTier && state.kind === 'generate' && state.pools.length === 1) return onStart(state.pools[0]!)
    confirmed.current = false
    setOpening((n) => n + 1)
    setOpen(true)
  }
  const confirm = (pool: CreditPool) => {
    if (confirmed.current) return
    confirmed.current = true
    setOpen(false)
    onStart(pool)
  }
  const dialog = <GenerateSheet key={opening} open={open} onOpenChange={setOpen} template={template} draft={draft} pickTier={pickTier} nested={nested} onConfirm={confirm} />
  return { request, dialog, chooseTier: pickTier && someTier }
}

// Remove watermark (paidOnly) counts paid credits only, as the action bar does.
function spendable(draft: WorkspaceDraft) {
  return draft.paidOnly ? { ...draft.choice.balance, free: 0 } : draft.choice.balance
}

type SheetProps = {
  open: boolean
  onOpenChange(open: boolean): void
  template: CatalogueTemplate
  draft: WorkspaceDraft
  pickTier: boolean
  nested: boolean
  onConfirm(pool: CreditPool): void
}

function GenerateSheet({ open, onOpenChange, template, draft, pickTier, nested, onConfirm }: SheetProps) {
  const t = useTranslations('app.generateDialog')
  const { state, values } = draft
  const pools = state.kind === 'generate' ? state.pools : []
  const [picked, setPicked] = useState<CreditPool | null>(null)
  // A pick only stands while that pool still covers the run (a tier change can take it away).
  const chosen = pools.length === 1 ? pools[0]! : picked && pools.includes(picked) ? picked : null
  const footer = <Footer state={state} chosen={chosen} orgOnly={draft.choice.orgOnly} onConfirm={onConfirm} onClose={() => onOpenChange(false)} />
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={t('title')} description={template.name} nested={nested} footer={footer}>
      {pickTier ? (
        <section aria-labelledby="gen-res-h" className="pt-4">
          <h3 id="gen-res-h" className="mb-3 text-label font-semibold">{t('resolution')}</h3>
          <ResolutionPicker options={templateOptions(template)} aspect={values.aspect} photoRatio={draft.photos.photos[0]?.originalRatio}
            value={values.resolution} costs={template.creditsCost} balance={spendable(draft)} onChange={(resolution) => draft.change({ resolution })} choice />
        </section>
      ) : null}
      <PoolSection pools={pools} picked={picked} onPick={setPicked} balance={draft.choice.balance} orgOnly={draft.choice.orgOnly} privateOnly={template.privateOnly === true} />
    </ResponsiveSheet>
  )
}

type PoolProps = { pools: CreditPool[]; picked: CreditPool | null; onPick(pool: CreditPool): void; balance: { paid: number; free: number }; orgOnly: boolean; privateOnly: boolean }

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

const rich = { cost: (chunks: ReactNode) => <span className="font-mono text-caption font-medium opacity-[.72]">{chunks}</span> }

type FooterProps = { state: WorkspaceDraft['state']; chosen: CreditPool | null; orgOnly: boolean; onConfirm(pool: CreditPool): void; onClose(): void }

function Footer({ state, chosen, orgOnly, onConfirm, onClose }: FooterProps) {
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
        <span>{t.rich('workspace.getCreditsCta', { ...rich, count: needed })}</span>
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
      <button type="button" disabled={!chosen} onClick={() => chosen && onConfirm(chosen)} className={buttonVariants({ variant: 'cta', size: 'cta', className: 'w-full' })}>
        <span>{t.rich('generateDialog.confirm', { ...rich, count: state.cost })}</span>
      </button>
    </>,
  )
}
