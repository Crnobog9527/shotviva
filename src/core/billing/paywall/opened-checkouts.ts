// Waffo has no call that closes a checkout page, so a discount it holds stays held for 30
// minutes (waffo/checkout-discount.ts). A buyer who comes back to the paywall and picks the same
// purchase again must land on that same page, not a new attempt the held discount refuses. The
// attempt that opened a Waffo page is kept for this tab (sessionStorage survives a reload and the
// back button), keyed by the request body, so choosing it again reuses its idempotency key and
// the server hands back the page it already opened. Stripe keeps its own cancel flow instead.

export type CheckoutAttempt = { body: string; id: string; created: number }

const KEY = "shotviva:waffo-checkouts"
// A little under Waffo's 30-minute session, so a recalled key never outlives its attempt.
const KEEP_MS = 29 * 60_000

function read(now: number): CheckoutAttempt[] {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? "[]")
    if (!Array.isArray(value)) return []
    return value.filter((a): a is CheckoutAttempt =>
      typeof a?.body === "string" && typeof a?.id === "string" && typeof a?.created === "number" && now - a.created < KEEP_MS)
  } catch {
    return []
  }
}

function write(list: CheckoutAttempt[]) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(list.slice(-10)))
  } catch {
    // Storage off or full: the buyer simply gets a new attempt, as before.
  }
}

export function recallOpened(body: string, now = Date.now()): CheckoutAttempt | null {
  return read(now).find(a => a.body === body) ?? null
}

export function rememberOpened(attempt: CheckoutAttempt, now = Date.now()) {
  write([...read(now).filter(a => a.body !== attempt.body), attempt])
}

export function forgetOpened(attempt: CheckoutAttempt, now = Date.now()) {
  write(read(now).filter(a => a.id !== attempt.id))
}

// The checkout return page: whatever this tab opened has been paid (or is being confirmed), so
// buying the same thing again must open a new page, never the paid one.
export function forgetAllOpened() {
  write([])
}
