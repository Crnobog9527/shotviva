import 'server-only'
import type { NextRequest } from 'next/server'

import { AppError } from '../../errors'
import { errorResponse, jsonResponse } from '../../api-response'
import { assertSameOrigin, requireApiUser } from '../api-guards'
import { createAdminSupabase } from '../supabase-admin'
import { mintHandoff } from './store'
import { handoffHash, newHandoffToken } from './token'

// POST /api/auth/handoff → { token } | { token: null }. The paywall's open-in-browser guide asks
// for it inside WeChat (use-wechat-guide.ts), for its own signed-in caller only. An account that
// cannot hand off (no verified phone, an admin, banned) gets { token: null } and the plain link.
// 20 per account per hour (login_handoff_mint). The reference is in this body and nowhere else: not
// logged, not in an error.
export async function handleHandoffMint(request: NextRequest): Promise<Response> {
  try {
    assertSameOrigin(request)
    const user = await requireApiUser()
    if (user.role === 'admin' || user.banned) return jsonResponse({ token: null })
    const token = newHandoffToken()
    const status = await mintHandoff(createAdminSupabase(), user.id, handoffHash(token) ?? '')
    if (status === 'rate_limited') throw new AppError('RATE_LIMITED', 'Too many hand-off links')
    return jsonResponse({ token: status === 'ok' ? token : null })
  } catch (error) {
    return errorResponse(error, 'auth-handoff')
  }
}
