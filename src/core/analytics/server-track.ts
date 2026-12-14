import 'server-only'

import { after } from 'next/server'

import type { Locale } from '../i18n/locales'
import { logger } from '../logger'
import { serverEnv } from '../env'
import { publicEnv } from '../public-env'
import { a7sPayment, sendToA7s } from './a7s/collect'
import { validateEvent, type EventProps, type ServerEventName } from './events'

// Server-side capture (ARCHITECTURE §16.2): signup, generate, checkout_start and purchase go
// straight to PostHog's capture endpoint with the same public project key the browser uses (only
// while PostHog is switched on). A7s takes only the payments from here (`purchase`, as its revenue,
// a7s/collect.ts) when A7S_SECRET_KEY is set; its other events come from the page.
// A plain fetch instead of posthog-node: one awaited request per event, no batching queue
// that a serverless function could freeze before it flushes.

const SEND_TIMEOUT_MS = 3_000

type Fetch = (input: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status'>>

export type ServerTrackerDeps = {
  key: string
  host: string
  fetch?: Fetch
  // Runs the send without holding the response; defaults to next/server `after`.
  schedule?: (task: () => Promise<void>) => void
  now?: () => Date
  // A7s's secret key, read per event; undefined when A7S_SECRET_KEY is unset. PostHog (`key`) and
  // A7s are independent; either, both or neither may be on.
  a7sSecret?: () => string | undefined
}

// `locale` rides on every event (ARCHITECTURE §16.2): the page's language for request-driven
// events, the buyer's checkout language for webhooks.
// `eventId`: an id unique to the real-world event (payment, checkout): A7s's order id for a payment,
// so a webhook replay never counts twice. `renewal` marks a subscription's later payment.
export type TrackContext = { distinctId: string; locale: Locale; eventId?: string | undefined; renewal?: boolean }

export type ServerTrack = <E extends ServerEventName>(event: E, props: EventProps<E>, ctx: TrackContext) => void

// `after` throws outside a request scope (scripts, tests); then the send just runs detached.
function scheduleAfterResponse(task: () => Promise<void>): void {
  try {
    after(task)
  } catch {
    void task()
  }
}

function readA7s(deps: ServerTrackerDeps): string | undefined {
  try {
    return deps.a7sSecret?.() || undefined
  } catch {
    return undefined
  }
}

async function send(deps: ServerTrackerDeps, body: unknown, event: string): Promise<void> {
  try {
    const response = await (deps.fetch ?? fetch)(new URL('/i/v0/e/', deps.host).toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (!response.ok) logger.warn('analytics event rejected', { event, status: response.status })
  } catch (error) {
    logger.warn('analytics event not sent', { event, error })
  }
}

// Never throws and never blocks the caller: a dropped event must not fail a sign-in,
// a generation or a payment webhook.
export function createServerTracker(deps: ServerTrackerDeps): ServerTrack {
  return (event, props, ctx) => {
    const a7s = event === 'purchase' ? readA7s(deps) : undefined
    if (!deps.key && !a7s) return
    const checked = validateEvent(event, props)
    if (!checked.ok) {
      logger.error('analytics event refused', { event, issues: checked.issues })
      return
    }
    const body = {
      api_key: deps.key,
      event,
      distinct_id: ctx.distinctId,
      properties: { ...checked.props, locale: ctx.locale, $lib: 'shotviva-server' },
      timestamp: (deps.now?.() ?? new Date()).toISOString(),
    }
    ;(deps.schedule ?? scheduleAfterResponse)(async () => {
      if (deps.key) await send(deps, body, event)
      if (a7s) {
        const amountUsd = (checked.props as { amount_usd?: unknown }).amount_usd
        const payment = a7sPayment({ kind: ctx.renewal ? 'renewal' : 'payment', orderId: ctx.eventId, amountUsd, at: deps.now?.() ?? new Date() })
        if (payment) await sendToA7s(a7s, [payment], (message, data) => logger.warn(message, { event, ...data }), deps.fetch)
      }
    })
  }
}

export const track: ServerTrack = createServerTracker({
  key: publicEnv.NEXT_PUBLIC_POSTHOG_KEY,
  host: publicEnv.NEXT_PUBLIC_POSTHOG_HOST,
  a7sSecret: () => serverEnv().A7S_SECRET_KEY,
})
