import type { GrowthPeriod } from './stats'

// Band ③ of the 工作台: the one funnel, 访客 → 注册 → 第一次出图 → 付费, with the count at each step
// and how many were lost since the step before. Sign-ups, first images and payers are database
// counts for the people who signed up in the period; visitors come from PostHog or PVUV.ai and
// are null when neither could be read.

export const TRAFFIC_STEPS = ['visitors', 'signup', 'image', 'paid'] as const
export type TrafficStepKey = (typeof TRAFFIC_STEPS)[number]

export type TrafficStep = {
  key: TrafficStepKey
  /** null: no source for this number. */
  count: number | null
  /** How many fewer than the closest earlier step that has a number; 0 when none were lost. */
  lost: number
  /** This step over the closest earlier step with a number; null with none, or above 100% (a source that missed people). */
  share: number | null
}

export function trafficFunnel(db: Pick<GrowthPeriod, 'signups' | 'new_users'>, visitors: number | null): TrafficStep[] {
  const values: Record<TrafficStepKey, number | null> = { visitors, signup: db.signups, image: db.new_users.first_image, paid: db.new_users.paid }
  let before: number | null = null
  return TRAFFIC_STEPS.map((key) => {
    const count = values[key]
    const lost = count !== null && before !== null && before > count ? before - count : 0
    const share = count !== null && before !== null && before > 0 && count <= before ? count / before : null
    if (count !== null) before = count
    return { key, count, lost, share }
  })
}

/** True when there is nothing to draw: no visitor number and nobody signed up. */
export function funnelIsEmpty(steps: readonly TrafficStep[]): boolean {
  return steps.every((step) => step.count === null || step.count === 0)
}
