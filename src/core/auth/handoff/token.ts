import 'server-only'

import { createHash, randomBytes } from 'node:crypto'

import { isHandoffToken } from './link'

// 32 random bytes; only the sha256 hex ever reaches the database (public.login_handoffs, 2065).
export function newHandoffToken(): string {
  return `svh_${randomBytes(32).toString('hex')}`
}

export function handoffHash(token: unknown): string | null {
  return isHandoffToken(token) ? createHash('sha256').update(token).digest('hex') : null
}
