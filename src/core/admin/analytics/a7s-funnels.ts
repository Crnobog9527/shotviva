import type { A7sRow } from './a7s-read'

// The four planned funnels, read from A7s as visitor counts per step (A7s has no funnel API).
// Each step is the number of people who viewed a page or sent an event in the period; the steps
// are not a sequence of the same people, so a later step can be larger than an earlier one. Events
// are sent from the browser only (generate only after a success). Payments reach A7s from our
// webhooks without a visitor (checkout carries no A7s id), so no funnel here has a payment step:
// paying people are the database funnel's 付款 on 总览.

export const HOME_PAGES = ['/', '/zh'] as const
export const PRICING_PAGES = ['/pricing', '/zh/pricing'] as const

type StepSource = { kind: 'home' } | { kind: 'pricing' } | { kind: 'events'; names: readonly string[] }
export type FunnelStepDef = { key: string; source: StepSource }
export type FunnelDef = { key: FunnelKey; steps: readonly FunnelStepDef[] }
export type FunnelKey = 'main' | 'pricing' | 'share' | 'generator'

const home: FunnelStepDef = { key: 'home', source: { kind: 'home' } }
const pricing: FunnelStepDef = { key: 'pricing', source: { kind: 'pricing' } }
const event = (key: string, ...names: string[]): FunnelStepDef => ({ key, source: { kind: 'events', names } })

export const A7S_FUNNELS: readonly FunnelDef[] = [
  { key: 'main', steps: [home, event('signup', 'signup'), event('generate', 'generate'), event('checkout_start', 'checkout_start')] },
  { key: 'pricing', steps: [pricing, event('checkout_start', 'checkout_start')] },
  {
    key: 'share',
    steps: [
      event('share_open', 'template_share_open', 'template_collection_open'),
      event('share_signup_start', 'template_share_signup_start', 'template_collection_signup_start'),
      event('signup', 'signup'),
      event('generate', 'generate'),
    ],
  },
  { key: 'generator', steps: [home, event('template_view', 'template_view'), event('upload', 'upload'), event('signup', 'signup')] },
]

export type FunnelInput = { events: readonly A7sRow[]; home: number | null; pricing: number | null }
export type FunnelStep = {
  key: string
  /** People who did this step in the period; null when its read failed. */
  visitors: number | null
  /** This step over the step before; null for the first step, with no number, or above 100%. */
  ofPrevious: number | null
  /** True when the step adds up several events, so one person can be counted more than once. */
  summed: boolean
}
export type FunnelReport = { key: FunnelKey; steps: FunnelStep[] }

function countOf(source: StepSource, input: FunnelInput): number | null {
  if (source.kind === 'home') return input.home
  if (source.kind === 'pricing') return input.pricing
  const byName = new Map(input.events.map((row) => [row.key, row.visitors]))
  return source.names.reduce((sum, name) => sum + (byName.get(name) ?? 0), 0)
}

export function buildFunnels(input: FunnelInput, defs: readonly FunnelDef[] = A7S_FUNNELS): FunnelReport[] {
  return defs.map((def) => {
    let before: number | null = null
    const steps = def.steps.map((step, index): FunnelStep => {
      const visitors = countOf(step.source, input)
      const ofPrevious = index > 0 && visitors !== null && before !== null && before > 0 && visitors <= before ? visitors / before : null
      before = visitors
      return { key: step.key, visitors, ofPrevious, summed: step.source.kind === 'events' && step.source.names.length > 1 }
    })
    return { key: def.key, steps }
  })
}
