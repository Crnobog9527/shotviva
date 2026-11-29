import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { ActionBar, ActionNotice } from '@/core/app-shell'
import { PaywallButton } from '@/core/billing/paywall'
import type { Resolution } from '@/core/templates/output-options'
import { buttonVariants } from '@/core/ui/button'

import type { CtaState } from './cta-state'
import { tierName } from './workspace-options'

const LABELS: Record<'wait' | 'need-photo' | 'uploading' | 'need-copy' | 'no-options' | 'need-size' | 'checking' | 'tier-pool', string> = {
  checking: 'checkingCta',
  'tier-pool': 'tierPoolCta',
  wait: 'wait',
  'need-photo': 'needPhoto',
  uploading: 'uploadingCta',
  'need-copy': 'needCopy',
  'no-options': 'noOptions',
  'need-size': 'pickSize',
}

// Rich-text tags the workspace messages use: the cost after the middle dot, a number in mono,
// and the key sentence of a notice in bone. Whole sentences stay in one message so word order
// can change per language.
const rich = {
  cost: (chunks: ReactNode) => <span className="text-caption font-medium opacity-[.72]">{chunks}</span>,
  mono: (chunks: ReactNode) => <span className="font-mono">{chunks}</span>,
  b: (chunks: ReactNode) => <b className="font-medium text-foreground">{chunks}</b>,
}

const monoCost = (chunks: ReactNode) => <span className="font-mono text-caption font-medium opacity-[.72]">{chunks}</span>

// Where the bar sits: the workspace page (fixed on phones, the end of the form below lg, sticky
// at the bottom of the form column from lg, B comp workspace.html) or pinned in the creation
// dialog under its scrolling form.
const PAGE = 'md:px-0 lg:sticky lg:bottom-0 lg:z-10 lg:mt-4 lg:bg-[linear-gradient(transparent,var(--background)_16px)] lg:pt-6 lg:pb-6'

// addFirst: Make again without its photo (T40) says what it will cost once the photo is in.
// limit: photos developing at once (TIER_LIMITS concurrency), said above a batch's Generate.
type Props = {
  state: CtaState
  resolution: Resolution
  batch: boolean
  onGenerate(): void
  placement?: 'page' | 'sheet'
  addFirst?: number | null
  limit?: number
  // Why the batch preflight said no (T107), when it was not a paywall moment.
  error?: string | null
  // A poster template (gallery-excluded root): free credits still watermark, but never publish.
  privateOnly?: boolean
  // The shop, phone or address fields still holding the cover's text (copy-examples.ts): one line
  // asking whether to use them, in place of the usual notice; Generate stays enabled.
  examplesLeft?: readonly string[]
  // An active org member (§6.5): only the org's credits pay, so a shortfall asks the org's admin
  // instead of opening the paywall (buying would not help while they are a member).
  orgOnly?: boolean
  // Phones pick the tier in the generate dialog (generate-choice.tsx): Generate reads plainly and
  // opens it whenever some tier is affordable, even if the one the form holds is not.
  chooseTier?: boolean
}

// The creation form's bottom bar: one notice line at most, then the one primary (DESIGN §4.3
// steps 4–5). The free-credit notice shows only when this photo would use free credits; a
// batch (T28) says how many photos and that it is paid credits only.
export function FormAction(props: Props) {
  if (props.orgOnly && props.state.kind === 'get-credits' && !props.chooseTier) return <OrgShortBar placement={props.placement ?? 'page'} />
  return <FormBar {...props} />
}

function FormBar({ placement = 'page', chooseTier = false, ...props }: Props) {
  const notice = { addFirst: null, limit: 1, error: null, privateOnly: false, examplesLeft: [], ...props }
  return (
    <ActionBar inline={placement === 'sheet'} className={placement === 'page' ? PAGE : undefined}>
      {chooseTier && props.state.kind === 'get-credits' ? null : <BarNotice {...notice} orgOnly={props.orgOnly === true} />}
      <Primary state={props.state} batch={props.batch} onGenerate={props.onGenerate} chooseTier={chooseTier} />
    </ActionBar>
  )
}

// An org member whose org credits cannot cover this job: say so and point at the org's admin.
function OrgShortBar({ placement }: { placement: 'page' | 'sheet' }) {
  const t = useTranslations('app.workspace')
  return (
    <ActionBar inline={placement === 'sheet'} className={placement === 'page' ? PAGE : undefined}>
      <ActionNotice><span role="status">{t('orgNeedsCredits')}</span></ActionNotice>
      <button type="button" disabled className={buttonVariants({ variant: 'glass', size: 'cta', className: 'w-full rounded-tile text-cta text-muted-foreground' })}>{t('orgShortCta')}</button>
    </ActionBar>
  )
}

// The bar's one line: the refusal, what Make again costs once its photo is in, the cover's text
// still in the shop / phone / address fields, or the usual notice.
function BarNotice({ state, resolution, addFirst, limit, error, privateOnly, examplesLeft, orgOnly }: Required<Pick<Props, 'state' | 'resolution' | 'addFirst' | 'limit' | 'error' | 'privateOnly' | 'examplesLeft' | 'orgOnly'>>) {
  const t = useTranslations('app.workspace')
  if (error) return <ActionNotice><span role="alert">{error}</span></ActionNotice>
  if (state.kind === 'need-photo' && addFirst !== null) return <ActionNotice>{t.rich('again.addFirst', { ...rich, count: addFirst })}</ActionNotice>
  if (state.kind === 'generate' && examplesLeft.length > 0) {
    return <ActionNotice><span role="status" className="text-primary">{t('examples.left', { fields: examplesLeft.join(t('examples.joiner')) })}</span></ActionNotice>
  }
  return <Notice state={state} resolution={resolution} limit={limit} privateOnly={privateOnly} orgOnly={orgOnly} />
}

// The one primary: Get credits (opens the paywall), Generate, or a disabled label saying what is
// missing.
function Primary({ state, batch, onGenerate, chooseTier }: { state: CtaState; batch: boolean; onGenerate(): void; chooseTier: boolean }) {
  const t = useTranslations('app.workspace')
  if (chooseTier && (state.kind === 'generate' || state.kind === 'get-credits')) {
    return (
      <button type="button" onClick={onGenerate} className={buttonVariants({ variant: 'cta', size: 'cta' })}>
        <span>{t('generatePlain')}</span>
      </button>
    )
  }
  if (state.kind === 'get-credits') {
    return (
      <PaywallButton trigger="insufficient_credits" options={{ moment: 'credits', needed: state.needed }} className={buttonVariants({ variant: 'cta-neutral', size: 'cta' })}>
        <span>{t.rich('getCreditsCta', { ...rich, count: state.needed })}</span>
      </PaywallButton>
    )
  }
  if (state.kind === 'generate') {
    return (
      <button type="button" onClick={onGenerate} className={buttonVariants({ variant: 'cta', size: 'cta' })}>
        <span>
          {state.count > 1
            ? t.rich('generateBatchCta', { cost: monoCost, count: state.count, total: state.cost })
            : t.rich('generateCta', { cost: monoCost, count: state.cost })}
        </span>
      </button>
    )
  }
  return (
    <button type="button" disabled className={buttonVariants({ variant: 'glass', size: 'cta', className: 'w-full rounded-tile text-cta text-muted-foreground' })}>
      {t(batch ? BATCH_LABELS[state.kind] : LABELS[state.kind])}
    </button>
  )
}

const BATCH_LABELS: typeof LABELS = { ...LABELS, 'need-photo': 'needPhotos', uploading: 'uploadingManyCta' }

// Only free credits cover a single photo: it will be public with the corner mark (§9 第 1 条). With
// both kinds the generate dialog asks and says it there.
const onlyFree = (state: CtaState) => state.kind === 'generate' && state.count === 1 && state.pools.join() === 'free'

function Notice({ state, resolution, limit, privateOnly, orgOnly }: { state: CtaState; resolution: Resolution; limit: number; privateOnly: boolean; orgOnly: boolean }) {
  const t = useTranslations('app')
  if (state.kind === 'generate' && state.count > 1) return <BatchNotice state={state} limit={limit} privacy={freePrivacy(privateOnly, orgOnly)} />
  if (onlyFree(state)) {
    return <ActionNotice>{t.rich(FREE_NOTICE.single[freePrivacy(privateOnly, orgOnly)], rich)}</ActionNotice>
  }
  if (state.kind === 'get-credits' && state.count > 1) {
    return <ActionNotice>{t.rich('workspace.batchNeedsPaid', { ...rich, count: state.count, total: state.cost })}</ActionNotice>
  }
  if (state.kind === 'get-credits') {
    return <ActionNotice>{t.rich('workspace.needsCredits', { ...rich, tier: tierName(resolution, t), count: state.cost })}</ActionNotice>
  }
  return <HoldNotice state={state} />
}

// What a free-pool work will be (§6.2, §9): public with the corner mark; private with it (a poster
// template); or an org's promotion sample, private to the org (an active member).
type FreePrivacy = 'public' | 'private' | 'promo'
const freePrivacy = (privateOnly: boolean, orgOnly: boolean): FreePrivacy => (orgOnly ? 'promo' : privateOnly ? 'private' : 'public')
const FREE_NOTICE = {
  single: { public: 'workspace.freeNotice', private: 'workspace.freeNoticePrivate', promo: 'workspace.freeNoticePromo' },
  batch: { public: 'workspace.batchFreeNotice', private: 'workspace.batchFreeNoticePrivate', promo: 'workspace.batchPromoNotice' },
} as const

// A batch paid from free credits only says so; otherwise its own line (count, cost, limit).
function BatchNotice({ state, limit, privacy }: { state: Extract<CtaState, { kind: 'generate' }>; limit: number; privacy: FreePrivacy }) {
  const t = useTranslations('app')
  if (state.pools.join() === 'free') return <ActionNotice>{t.rich(FREE_NOTICE.batch[privacy], rich)}</ActionNotice>
  return <ActionNotice>{t.rich('workspace.batch.notice', { ...rich, count: state.count, each: state.cost / state.count, limit })}</ActionNotice>
}

// Why the bar holds: the tier's pool cannot pay (1996: 1K is free credits only, a batch or Remove
// watermark paid only), or the concurrency limit.
function HoldNotice({ state }: { state: CtaState }) {
  const t = useTranslations('app')
  if (state.kind === 'tier-pool') return <ActionNotice><span role="status">{t(state.reason === 'free-only' ? 'tiers.freeOnly' : 'tiers.paidOnly')}</span></ActionNotice>
  if (state.kind === 'wait') return <ActionNotice>{t('workspace.waitNotice', { count: state.limit })}</ActionNotice>
  return null
}
