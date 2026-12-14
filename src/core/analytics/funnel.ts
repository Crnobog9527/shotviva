import 'server-only'

import type { Locale } from '../i18n/locales'
import type { EventProps } from './events'
import { track } from './server-track'

// Typed entry points for T9 (checkout and payment webhooks). Both are server events so an
// ad blocker cannot drop them (ARCHITECTURE §16.2); both are fire-and-forget.

// When the Checkout Session (Stripe) or hosted checkout (Waffo) has been created.
// `eventId`: the checkout's own id.
export function trackCheckoutStart(userId: string, props: EventProps<'checkout_start'>, locale: Locale, eventId?: string): void {
  track('checkout_start', props, { distinctId: userId, locale, eventId })
}

// Back from the hosted checkout without paying (Stripe's cancel_url, T74).
export function trackCheckoutCancel(userId: string, props: EventProps<'checkout_cancel'>, locale: Locale): void {
  track('checkout_cancel', props, { distinctId: userId, locale })
}

// After the webhook has credited the purchase (apply_purchase applied: true), never on a replay.
// `eventId`: the payment's own id (Stripe session or invoice, Waffo payment), A7s's order id.
// `a7s.renewal`: a subscription's later payment; A7s gets every payment as revenue (server-track.ts).
// No visitor id rides along: putting one into the checkout's metadata could make a retried
// checkout differ from its first try under the same idempotency key, and checkout never depends
// on analytics. A7s's revenue therefore has no source; revenue by source stays our own (first touch).
export function trackPurchase(userId: string, props: EventProps<'purchase'>, locale: Locale, eventId?: string, a7s?: { renewal?: boolean }): void {
  track('purchase', props, { distinctId: userId, locale, eventId, renewal: a7s?.renewal ?? false })
}

export function trackInviteReward(inviterId: string, props: EventProps<'invite_reward'>, locale: Locale): void {
  track('invite_reward', props, { distinctId: inviterId, locale })
}
