import type { NextRequest } from 'next/server'

import { handleHandoffMint } from '@/core/auth/handoff'

// Signed-in, same-origin POST only (core/auth/handoff/mint-route.ts): a one-time sign-in hand-off
// reference for the caller's own account, for the WeChat open-in-browser guide.
export function POST(request: NextRequest) {
  return handleHandoffMint(request)
}
