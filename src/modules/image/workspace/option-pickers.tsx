'use client'

import { useFormatter, useTranslations } from 'next-intl'

import type { ImageOptions } from '@/core/templates/image-options'
import { chargeAnyPool, type Balance } from '@/core/billing/pools'
import type { CreditsCost } from '@/core/templates/pricing'
import type { OutputAspect, Resolution } from '@/core/templates/output-options'
import { setCredits } from '@/core/templates/set-price'
import { cn } from '@/core/ui/cn'

import { canAfford } from './cta-state'
import { sizeChoices, TIER_OPTIONS, tierSize } from './workspace-options'

const radioInput = 'peer sr-only'
const focusRing = 'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring'

// Size (DESIGN §4.3 step 3): eight tiles four across, each with a drawn ratio glyph. A native
// radio stays in the DOM for keyboard and screen readers.
// The edit panel renders it too (T47), under its own heading and radio name.
type SizeProps = { options: ImageOptions; photoRatio?: number | null; value: OutputAspect; onChange(next: OutputAspect): void; name?: string; labelledBy?: string }

export function SizePicker({ value, onChange, options, photoRatio, name = 'size', labelledBy = 'size-h' }: SizeProps) {
  const t = useTranslations('app.sizes')
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="grid grid-cols-4 gap-2">
      {sizeChoices(options, photoRatio).map((size) => (
        <label key={size.id} className="relative cursor-pointer">
          <input type="radio" name={name} value={size.nearest ? 'closest' : size.id} checked={value === size.id} onChange={() => onChange(size.id)} className={radioInput} />
          <span className={cn('flex min-h-[100px] flex-col items-center justify-end gap-2 rounded-button px-1 py-3 text-center transition-[box-shadow,background]', focusRing, value === size.id ? 'chosen' : 'hairline bg-card')}>
            <span className="grid h-[34px] w-10 place-items-center">
              <i
                className={cn('block rounded-[3px] border-[1.5px]', size.glyph.dashed && 'border-dashed', value === size.id ? 'border-primary bg-safelight-tint' : 'border-[var(--glyph)]')}
                style={{ width: size.glyph.w, height: size.glyph.h }}
              />
            </span>
            <b className="text-caption leading-none font-semibold tracking-[-0.02em]">{size.nearest ? t('closest', { ratio: size.nearest }) : t(size.id)}</b>
            {!size.nearest && <small className={cn('text-caption leading-none text-muted-foreground', size.ratio && 'font-mono tracking-[-0.03em]')}>{size.ratio ?? t('asShot')}</small>}
          </span>
        </label>
      ))}
    </div>
  )
}

type ResolutionProps = {
  options: ImageOptions; value: Resolution; costs: CreditsCost; balance: Balance | null; onChange(next: Resolution): void
  // The chosen size and the first photo's ratio, so each card shows the real output pixels.
  aspect?: OutputAspect; photoRatio?: number | null
  // Images one run makes (a poster set's pages): each card then shows that set's total.
  images?: number
  // 作品编辑 is charged paid first without asking (1897): the short use line, no pool note.
  anyPool?: boolean
  // The pages that send a pool choice (2026-11-29): each card says in plain words what the tier
  // is good for. Without either flag, the short use line.
  choice?: boolean
}

type PoolMode = 'any' | 'choice' | 'use'

// Signed out (no balance) nothing is greyed: the sign-up gift decides later. Either pool pays any
// tier everywhere now (2042); an edit only differs in charging paid first without asking.
function tierAffordable(balance: Balance | null, cost: number, mode: PoolMode): boolean {
  if (!balance) return true
  return mode === 'any' ? chargeAnyPool(balance, cost) !== null : canAfford(balance, cost)
}

// What the tier is for: one plain line where the user picks the pool (the generate dialog, the
// desktop form and the poster editor, 总控 2026-11-29); else the short use line (an edit).
function TierNote({ tier, mode }: { tier: Resolution; mode: PoolMode }) {
  const t = useTranslations('app')
  return <>{t(mode === 'choice' ? `tiers.${tier}.plain` : `tiers.${tier}.use`)}</>
}

// Resolution (DESIGN §4.3 step 3b): 1K / 2K / 4K as stacked cards with the output size and this
// template's credits on the right; under the name, the short use line or, with `choice`, a plain
// line on what the tier is good for (DESIGN step 6). A tier no pool can cover shows its credits greyed. Only the
// tiers the template's model supports are offered.
export function ResolutionPicker({ value, costs, balance, onChange, options, aspect = 'original', photoRatio, images = 1, anyPool = false, choice = false }: ResolutionProps) {
  const t = useTranslations('app')
  const format = useFormatter()
  const mode: PoolMode = anyPool ? 'any' : choice ? 'choice' : 'use'
  return (
    <div role="radiogroup" aria-labelledby="res-h" className="grid gap-2">
      {TIER_OPTIONS.filter(({ id }) => options.resolutions.includes(id)).map((tier) => {
        const cost = setCredits(costs[tier.id], images)
        const affordable = tierAffordable(balance, cost, mode)
        const size = tierSize(tier.id, aspect, photoRatio)
        return (
          <label key={tier.id} className="relative cursor-pointer">
            <input type="radio" name="resolution" value={tier.id} checked={value === tier.id} onChange={() => onChange(tier.id)} className={radioInput} />
            <span className={cn('grid min-h-16 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-control py-4 pr-4 pl-4 transition-[box-shadow,background]', focusRing, value === tier.id ? 'chosen' : 'hairline bg-card')}>
              <span className="flex items-baseline gap-2 text-body leading-[1.2] font-semibold">
                {t(`tiers.${tier.id}.name`)}
                <span className="font-mono text-caption leading-none font-normal text-muted-foreground">{size ? t(options.exactPixels === false ? 'units.sizeApprox' : 'units.size', size) : t('units.px', { px: tier.px })}</span>
              </span>
              <span className={cn('col-start-2 row-span-2 row-start-1 text-right font-display text-[24px] leading-none', !affordable && 'text-muted-foreground')}>
                {format.number(cost)}
                <small className="mt-1 block font-sans text-caption leading-none text-muted-foreground">{t(images > 1 ? 'creditsPerSet' : 'creditsUnit', { count: cost, images })}</small>
              </span>
              <span className="col-start-1 text-caption text-muted-foreground">
                <TierNote tier={tier.id} mode={mode} />
                {affordable ? null : <span className="sr-only"> {t('tiers.notEnough')}</span>}
              </span>
            </span>
          </label>
        )
      })}
    </div>
  )
}
