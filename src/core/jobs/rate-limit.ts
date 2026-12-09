import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import type { TierLimits } from '../billing/tier-limits'
import { AppError } from '../errors'

// Per-account limit on generation (AGENTS §6: Vercel Firewall limits by IP in front of
// this). Deliberately simple: counted from generation_jobs, no extra table or service.
//   - at most `concurrency` jobs in flight per account
//   - at most `perWindow` jobs started per WINDOW_MS
// Both come from the account's tier (TIER_LIMITS, ARCHITECTURE §6.2): a Max batch of 30 needs
// more than Starter's 20 per window. Two requests racing can both pass; credits are still
// reserved atomically, so the worst case is one extra provider call, not free images. The
// partner route (T7) reuses this.
export const RATE_LIMIT = {
  WINDOW_MS: 10 * 60 * 1000,
  // A job still 'running' after the 300s function limit died with its function; stop counting it
  // so it cannot lock the account until the stale sweep (15 minutes) fails it.
  RUNNING_STALE_MS: 6 * 60 * 1000,
} as const

type RecentJob = { status: string; created_at: string; recovery_until?: string | null }
export type RateLimits = Pick<TierLimits, 'concurrency' | 'perWindow'>

// A 'running' row younger than the function limit is really in flight, unless it is held while
// its image is looked up (recovery D): a held job makes no provider call, so it never takes a slot.
// The browser scheduler (isHeld) and listRunningJobIds apply the same rule.
export function isLiveRunning(job: RecentJob, now: Date): boolean {
  if (job.status !== 'running') return false
  if (job.recovery_until != null && new Date(job.recovery_until).getTime() > now.getTime()) return false
  return now.getTime() - new Date(job.created_at).getTime() < RATE_LIMIT.RUNNING_STALE_MS
}

// What the user sees as in progress: a live job, or one held while its image is looked up
// (recovery D, up to 13 minutes after it started). A held job makes no provider call, so
// isLiveRunning does not count it against the concurrency limit (it still counts per window).
export function isShownRunning(job: { status: string; createdAt: Date; recoveryUntil?: Date | null }, now: Date): boolean {
  if (job.status !== 'running') return false
  return now.getTime() - job.createdAt.getTime() < RATE_LIMIT.RUNNING_STALE_MS
    || (job.recoveryUntil != null && job.recoveryUntil.getTime() > now.getTime())
}

export function rateLimitVerdict(recent: RecentJob[], now: Date, limits: RateLimits): 'ok' | 'too_many_running' | 'too_many_recent' {
  const running = recent.filter((job) => isLiveRunning(job, now))
  if (running.length >= limits.concurrency) return 'too_many_running'
  if (recent.length >= limits.perWindow) return 'too_many_recent'
  return 'ok'
}

// A request that names its job, by id (web retries) or by Idempotency-Key (partner calls), is a
// replay of that one job, so that job's row never counts against it: concurrent replays settle as
// one job in reserve_credits instead of rate-limiting each other once the limit is 1. Matching
// the key matters for the partner route, which has no job id until reserve_credits creates the
// row: a same-key call that looked the key up just before the first call inserted its job used to
// get a 429 here (CI flake in tests/db/partner-generate, 2026-11-06).
export type ReplayOf = { jobId?: string; idempotencyKey?: string | null }

export function countsAgainst(job: { id: string; idempotency_key: string | null }, replay: ReplayOf): boolean {
  if (replay.jobId && job.id === replay.jobId) return false
  if (replay.idempotencyKey && job.idempotency_key === replay.idempotencyKey) return false
  return true
}

export async function assertWithinRateLimit(
  client: SupabaseClient,
  userId: string,
  now: Date,
  limits: RateLimits,
  replay: ReplayOf = {},
): Promise<void> {
  const since = new Date(now.getTime() - RATE_LIMIT.WINDOW_MS).toISOString()
  // One row past the window cap is enough to decide, and the caller's own row may be in it.
  // Served by generation_jobs(user_id, created_at).
  const { data, error } = await client
    .from('generation_jobs')
    .select('id, status, created_at, idempotency_key, recovery_until')
    .eq('user_id', userId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(limits.perWindow + 1)
    .returns<(RecentJob & { id: string; idempotency_key: string | null })[]>()
  if (error) throw new AppError('INTERNAL', `rate limit lookup failed: ${error.message}`)
  const others = data.filter((job) => countsAgainst(job, replay))
  const verdict = rateLimitVerdict(others, now, limits)
  if (verdict === 'too_many_running') throw new AppError('RATE_LIMITED', 'Wait for one of your photos to finish')
  if (verdict === 'too_many_recent') throw new AppError('RATE_LIMITED', 'Too many images in a short time; try again in a few minutes')
}
