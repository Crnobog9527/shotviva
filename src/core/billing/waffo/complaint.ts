import 'server-only'

import { z } from 'zod'

import { notifyOwner, type WaffoComplaintAlert } from '../../alerts'
import { logger } from '../../logger'
import { toCents } from './payment-facts'
import type { WaffoEvent } from './webhook'

// dispute.* (docs.waffo.ai Webhooks 「Customer complaint payload」, read 2026-12-22): a buyer's
// complaint in Waffo's Consumer Portal or to WeChat Pay. Not a chargeback: no money moves and
// nothing is written here, the Owner is only told to answer in the Waffo Dashboard (Owner
// 2026-12-22). The complaint's text and the buyer's email stay out of the message and the logs.

export type WaffoComplaintOutcome = 'complaint_alerted' | 'complaint_noted'

const text = z.string().nullable().catch(null)
const complaintSchema = z.object({
  disputeId: z.string().regex(/^DSP_[A-Za-z0-9]+$/).nullable().catch(null),
  source: text,
  status: text,
  previousStatus: text,
  escalated: z.boolean().catch(false),
  respondBy: text,
  paymentId: z.string().regex(/^PAY_[A-Za-z0-9]+$/).nullable().catch(null),
  amount: z.string().regex(/^\d{1,7}(\.\d{1,2})?$/).nullable().catch(null),
  currency: z.string().regex(/^[A-Za-z]{3}$/).nullable().catch(null),
})
type Complaint = z.infer<typeof complaintSchema>
const dataSchema = z.object({ dispute: complaintSchema.catch(complaintSchema.parse({})) })

const ENDED: readonly (string | null)[] = ['resolved', 'closed']

// null: a change that asks nothing of the Owner (their own reply, a refund on its way, the end).
function stageOf(event: WaffoEvent, c: Complaint): WaffoComplaintAlert['stage'] | null {
  if (event.eventType === 'dispute.created') return 'created'
  if (event.eventType === 'dispute.message_received') return 'message'
  if (c.escalated) return 'escalated'
  return ENDED.includes(c.previousStatus) && !ENDED.includes(c.status) ? 'reopened' : null
}

function isoOrNull(value: string | null): string | null {
  const ms = value ? Date.parse(value) : Number.NaN
  return Number.isNaN(ms) ? null : new Date(ms).toISOString()
}

export async function reportWaffoComplaint(event: WaffoEvent): Promise<WaffoComplaintOutcome> {
  const { dispute: c } = dataSchema.parse(event.data)
  const stage = stageOf(event, c)
  logger.info('waffo complaint', { event_id: event.eventId, status: c.status, source: c.source, stage, waffo_payment_id: c.paymentId })
  if (!stage) return 'complaint_noted'
  notifyOwner({
    kind: 'waffo_complaint',
    stage,
    complaintId: c.disputeId ?? event.eventId,
    eventId: event.eventId,
    wechat: c.source === 'wechat',
    respondBy: isoOrNull(c.respondBy),
    // The notifier reads who and what from our payment row; the event's amount stands in without one.
    waffoPaymentId: c.paymentId,
    userId: null,
    productId: null,
    amount: c.amount === null || c.currency === null ? null : { cents: toCents(c.amount), currency: c.currency.toLowerCase() },
  })
  return 'complaint_alerted'
}
