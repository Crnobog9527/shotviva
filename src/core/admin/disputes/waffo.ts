import 'server-only'

import { z } from 'zod'

import { callRpc, type RpcClient } from '@/core/billing'
import type { LiveDispute } from '@/core/billing/stripe'
import { chargebackNeedsResponse } from '@/core/billing/waffo'

// Waffo cases on /admin/disputes (ARCHITECTURE §6.3 「Waffo 拒付」). Their state is the last
// event's, kept on our row, given in the shape Stripe's live state has so the list, the countdown
// and the three-day reminder treat both alike. Nothing is answered here: that is Waffo's Dashboard.

export const isWaffoDispute = (id: string): boolean => id.startsWith('CHB_')

const time = z.string().transform((value) => new Date(value))
const stateSchema = z.object({ id: z.string(), status: z.string(), cycle: z.string().nullable(), closed_status: z.string().nullable(), due_by: time.nullable() })
type State = z.output<typeof stateSchema>

// STATUS_ZH's keys. warning_closed is how a first cycle is closed once the second takes over.
function statusOf(state: State): string {
  if (state.closed_status === 'warning_closed') return 'second_cycle_opened'
  if (state.closed_status) return state.closed_status
  if (chargebackNeedsResponse(state.status)) return 'needs_response'
  return /REVIEW/i.test(state.status) ? 'under_review' : state.status
}

export function waffoLive(state: State): LiveDispute {
  const status = statusOf(state)
  return { id: state.id, status, dueBy: state.due_by, submissionCount: 0, hasEvidence: false, open: status === 'needs_response' && state.due_by !== null, text: {}, files: {} }
}

export async function waffoLiveById(db: RpcClient, ids: readonly string[]): Promise<Map<string, LiveDispute>> {
  const waffo = ids.filter(isWaffoDispute)
  if (waffo.length === 0) return new Map()
  const states = await callRpc(db, 'admin_waffo_dispute_states', { p_ids: waffo }, z.array(stateSchema))
  return new Map(states.map((state) => [state.id, waffoLive(state)]))
}
