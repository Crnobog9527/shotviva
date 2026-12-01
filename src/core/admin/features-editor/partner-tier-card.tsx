'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'

import { useAdminAction } from '../shell/use-admin-action'
import type { ActionResult } from '../templates/types'
import { SettingKey } from './setting-key'

type Tier = '1k' | '2k' | '4k'
export type PartnerTierCardState = { tier: Tier; updatedAt: string | null; updatedBy: string | null }

// 伙伴接口出图档位 (2050, Owner 2026-12-01): the one tier Graylum's calls are made and charged at.
// No fallback: a template that does not sell this tier is not offered to Graylum.
export const PARTNER_TIER_COPY = {
  title: 'Graylum 合作接口：出图清晰度',
  purpose: 'Graylum 通过合作接口调用时，一律按这里选的清晰度出图、按模板这一档的价格扣积分，Graylum 看到的模板价格也是这一档。',
  body: '改了马上生效，下一次调用就按新的档位。模板没开放这一档（停售或模型做不出）时，Graylum 那边看不到也调用不了这个模板，不会自动换成别的档。',
  tiers: { '1k': '1K', '2k': '2K', '4k': '4K' } as Record<Tier, string>,
  never: '从没改过，一直是 1K。',
  last: (by: string | null, at: string) => `上次由 ${by ?? '管理员'} 于 ${new Date(at).toLocaleString('zh-CN', { hour12: false })} 修改。`,
  save: '保存',
  saved: '已保存，下一次 Graylum 调用就按这个清晰度。',
  overview: (tier: Tier) => `按 ${tier.toUpperCase()} 出图`,
}

export function PartnerTierCard({ state, save }: { state: PartnerTierCardState; save: (input: { tier: Tier; expected: Tier }) => Promise<ActionResult> }) {
  const COPY = PARTNER_TIER_COPY
  const [value, setValue] = useState<Tier>(state.tier)
  const { pending, error, notice, run } = useAdminAction()
  const submit = () => run(async () => {
    const result = await save({ tier: value, expected: state.tier })
    return result.ok ? { ok: true as const, value: undefined } : result
  }, () => COPY.saved)
  return (
    <section id="partner_resolution" className="grid scroll-mt-20 gap-3 rounded-lg border border-border bg-card p-4" aria-labelledby="partner-tier-title">
      <h2 id="partner-tier-title" className="font-medium">{COPY.title}</h2>
      <p className="text-sm text-muted-foreground">{COPY.purpose} {COPY.body}</p>
      <form className="flex flex-wrap items-center gap-3" onSubmit={(event) => { event.preventDefault(); submit() }}>
        <div role="radiogroup" aria-labelledby="partner-tier-title" className="flex gap-2">
          {(['1k', '2k', '4k'] as const).map((tier) => (
            <label key={tier} className="flex min-h-11 items-center gap-1.5 rounded-md border border-border px-3 text-sm">
              <input type="radio" name="partner-tier" value={tier} checked={value === tier} onChange={() => setValue(tier)} />
              {COPY.tiers[tier]}
            </label>
          ))}
        </div>
        <Button type="submit" disabled={pending || value === state.tier}>{COPY.save}</Button>
        {error ? <p className="text-sm text-destructive">{error}</p> : notice ? <p className="text-sm text-muted-foreground" role="status">{notice}</p> : null}
      </form>
      <p className="text-xs text-muted-foreground">{state.updatedAt ? COPY.last(state.updatedBy, state.updatedAt) : COPY.never}</p>
      <SettingKey name="partner_resolution" />
    </section>
  )
}
