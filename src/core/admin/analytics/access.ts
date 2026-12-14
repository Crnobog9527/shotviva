import 'server-only'

import { serverEnv } from '../../env'
import { publicEnv } from '../../public-env'
import type { PostHogAccess } from './posthog-query'

// Whether PostHog is switched on (NEXT_PUBLIC_POSTHOG_ENABLED, core/public-env-schema.ts). Off:
// nothing is sent to it, so nothing is read from it either, and the page says so.
export const posthogOn = (): boolean => Boolean(publicEnv.NEXT_PUBLIC_POSTHOG_KEY)

// The read-only personal key and project (T74). Null until both are set, or while PostHog is
// switched off; the page then says why instead of showing numbers.
export function posthogAccess(): PostHogAccess | null {
  if (!posthogOn()) return null
  const env = serverEnv()
  if (!env.POSTHOG_PERSONAL_API_KEY || !env.POSTHOG_PROJECT_ID) return null
  return { apiKey: env.POSTHOG_PERSONAL_API_KEY, projectId: env.POSTHOG_PROJECT_ID }
}

// Only the project id ever reaches the page (for the PostHog links), never the key.
export function posthogProjectId(): string | null {
  return posthogAccess()?.projectId ?? null
}

// A7s's read access: the workspace read key and, when set, the internal site id (else looked up
// from /api/sites in a7s-load.ts). Null without a key; the traffic parts then say A7s is not
// connected. The key never leaves the server.
export function a7sReadConfig(): { key: string; siteId: string | null } | null {
  const env = serverEnv()
  return env.A7S_API_KEY ? { key: env.A7S_API_KEY, siteId: env.A7S_SITE_ID ?? null } : null
}
