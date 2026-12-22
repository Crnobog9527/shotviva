import 'server-only'

import { z } from 'zod'

import { notifyOwner, type DisputeOpenedAlert } from '../../alerts'
import { captureAlert } from '../../analytics/capture-error'
import { logger } from '../../logger'
import { callRpc, type RpcClient } from '../rpc'
import { chargebackOutcome } from './chargeback-status'
import { toCents } from './payment-facts'
import type { WaffoEvent } from './webhook'

// chargeback.filed / chargeback.updated (ARCHITECTURE §6.3 「Waffo 拒付」; docs.waffo.ai Webhooks,
// read 2026-12-22): the buyer's bank took the payment back. record_waffo_chargeback puts the case
// through the same rules as a Stripe dispute (credits taken back, buyer banned, commission held;
// won → credits returned). Answering or accepting the case happens in the Waffo Dashboard only, and
// a payment under chargeback must not be refunded as well: the alert says both.

export type WaffoChargebackOutcome = 'opened' | 'updated' | 'won' | 'lost' | 'superseded' | 'reversed' | 'stale' | 'unknown_payment'

// Every field may be null (Waffo passes through what the provider knows), so one odd or missing
// value must not lose the event: it is read as null.
const text = z.string().trim().min(1).max(64).nullable().catch(null)
const factsSchema = z.object({
  chargebackId: z.string().regex(/^CHB_[A-Za-z0-9]+$/).nullable().catch(null),
  lifeCycle: text,
  status: text,
  disputedAmount: z.string().regex(/^\d{1,7}(\.\d{1,2})?$/).nullable().catch(null),
  currency: z.string().regex(/^[A-Za-z]{3}$/).nullable().catch(null),
  deadline: z.string().nullable().catch(null),
})
const dataSchema = z.object({
  paymentId: z.string().regex(/^PAY_[A-Za-z0-9]+$/).nullable().catch(null),
  chargeback: factsSchema.catch(factsSchema.parse({})),
})

const recordedSchema = z.object({
  user_id: z.uuid().nullable(),
  payment_id: z.number().int().nullable(),
  product_id: z.string().nullable(),
  stale: z.boolean(),
  created: z.boolean(),
  closed: z.boolean(),
  superseded: z.boolean(),
  reversed: z.boolean(),
  second_cycle: z.boolean(),
  auto_banned: z.boolean().default(false),
  credits_clawed_back: z.number().int().nullable().default(null),
  clawback_shortfall: z.number().int().nullable().default(null),
  credits_restored: z.number().int().default(0),
  amount: z.number().int(),
  currency: z.string(),
})
type Recorded = z.infer<typeof recordedSchema>

type Case = {
  id: string | null
  paymentId: string | null
  cycle: string | null
  status: string
  outcome: 'open' | 'won' | 'lost'
  known: boolean
  at: string
  cents: number | null
  currency: string | null
  dueBy: string | null
}

function isoOrNull(value: string | null | undefined): string | null {
  const ms = value ? Date.parse(value) : Number.NaN
  return Number.isNaN(ms) ? null : new Date(ms).toISOString()
}

// A redelivery repeats the event's own timestamp, which is what orders the events of one case.
const eventTime = (event: WaffoEvent, inId: string | undefined) => isoOrNull(event.timestamp) ?? isoOrNull(inId) ?? new Date().toISOString()

// An amount only counts with its currency; without them the database takes the payment's own.
function disputed(facts: z.infer<typeof factsSchema>): Pick<Case, 'cents' | 'currency'> {
  if (facts.disputedAmount === null || facts.currency === null) return { cents: null, currency: null }
  return { cents: toCents(facts.disputedAmount), currency: facts.currency.toLowerCase() }
}

function parseCase(event: WaffoEvent): Case {
  const { paymentId, chargeback: facts } = dataSchema.parse(event.data)
  // eventId is CHB_… for a filing and CHB_…-<ISO time> for an update.
  const inEvent = /^(CHB_[A-Za-z0-9]+)(?:-(.+))?$/.exec(event.eventId)
  return {
    id: facts.chargebackId ?? inEvent?.[1] ?? null,
    paymentId,
    cycle: facts.lifeCycle?.toUpperCase() ?? null,
    status: facts.status ?? 'UNKNOWN',
    ...chargebackOutcome(facts.status),
    at: eventTime(event, inEvent?.[2]),
    ...disputed(facts),
    dueBy: isoOrNull(facts.deadline),
  }
}

type Stage = NonNullable<DisputeOpenedAlert['waffo']>['stage']

function openedAlert(event: WaffoEvent, c: Case, row: Recorded, stage: Stage): DisputeOpenedAlert {
  return {
    kind: 'dispute_opened',
    disputeId: c.id ?? event.eventId,
    userId: row.user_id,
    productId: row.product_id,
    amount: { cents: row.amount, currency: row.currency },
    credits: row.credits_clawed_back === null ? null : { clawedBack: row.credits_clawed_back, shortfall: row.clawback_shortfall ?? 0 },
    waffo: { stage, dueBy: c.dueBy, autoBanned: row.auto_banned },
  }
}

const caseFields = (event: WaffoEvent, c: Case) => ({
  event_id: event.eventId, dispute_id: c.id, waffo_payment_id: c.paymentId, status: c.status, cycle: c.cycle, due_by: c.dueBy,
})

const fieldsOf = (event: WaffoEvent, c: Case, row: Recorded) => ({
  ...caseFields(event, c),
  payment_id: row.payment_id,
  user_id: row.user_id,
  credits_clawed_back: row.credits_clawed_back,
  clawback_shortfall: row.clawback_shortfall,
  credits_restored: row.credits_restored,
})

// No case or no payment on the event: nothing to attach it to, the Owner matches it by hand.
function unmatched(event: WaffoEvent, c: Case): WaffoChargebackOutcome {
  const fields = caseFields(event, c)
  logger.warn('waffo chargeback without a payment', fields)
  captureAlert('dispute_opened', 'Waffo chargeback names no payment: adjust credits by hand', { fields })
  notifyOwner({
    kind: 'dispute_opened',
    disputeId: c.id ?? event.eventId,
    userId: null,
    productId: null,
    amount: c.cents === null || c.currency === null ? null : { cents: c.cents, currency: c.currency },
    credits: null,
    waffo: { stage: 'unmatched', dueBy: c.dueBy, autoBanned: false },
  })
  return 'unknown_payment'
}

function reportOpened(event: WaffoEvent, c: Case, row: Recorded, stage: Stage): void {
  const fields = fieldsOf(event, c, row)
  captureAlert('dispute_opened', `Waffo chargeback ${c.id}: ${stage} (${c.status})`, { fields })
  if ((row.clawback_shortfall ?? 0) > 0) {
    captureAlert('clawback_shortfall', `Waffo chargeback ${c.id}: ${row.clawback_shortfall} credits could not be clawed back (already spent)`, { fields })
  }
  notifyOwner(openedAlert(event, c, row, stage))
}

function reportClosed(event: WaffoEvent, c: Case, row: Recorded): void {
  const won = c.outcome === 'won'
  const result = won ? `kept, ${row.credits_restored} credits returned` : 'lost, credits stay clawed back'
  captureAlert('dispute_closed', `Waffo chargeback ${c.id} closed (${c.status}): ${result}`, { level: 'warning', fields: fieldsOf(event, c, row) })
  notifyOwner({
    kind: 'dispute_closed',
    disputeId: c.id ?? event.eventId,
    won,
    creditsReturned: won ? row.credits_restored : null,
    userId: row.user_id,
    productId: row.product_id,
    amount: { cents: row.amount, currency: row.currency },
  })
}

function report(event: WaffoEvent, c: Case, row: Recorded): WaffoChargebackOutcome {
  if (row.stale) return 'stale'
  // A first-cycle event after the second cycle took over: that one alerts.
  if (row.superseded) return 'superseded'
  if (row.closed) {
    reportClosed(event, c, row)
    return c.outcome === 'won' ? 'won' : 'lost'
  }
  if (row.reversed) {
    reportOpened(event, c, row, 'reversed')
    return 'reversed'
  }
  if (!row.created && !row.second_cycle) return 'updated'
  reportOpened(event, c, row, row.second_cycle ? 'second_cycle' : 'filed')
  return row.created ? 'opened' : 'updated'
}

// Throws on a database failure, so the webhook answers 500 and Waffo redelivers.
export async function recordWaffoChargeback(db: RpcClient, event: WaffoEvent): Promise<WaffoChargebackOutcome> {
  const c = parseCase(event)
  if (!c.known) {
    // Left open: the credits stay taken until a status we know, or the Owner, settles it.
    captureAlert('dispute_opened', `Waffo chargeback status not known: ${c.status}`, { level: 'warning', fields: caseFields(event, c) })
  }
  if (!c.id || !c.paymentId) return unmatched(event, c)
  const row = await callRpc(
    db,
    'record_waffo_chargeback',
    {
      p_case_id: c.id,
      p_payment_ref: c.paymentId,
      p_cycle: c.cycle,
      p_status: c.status,
      p_outcome: c.outcome,
      p_event_at: c.at,
      p_amount: c.cents,
      p_currency: c.currency,
      p_reason: 'waffo_chargeback',
      p_due_by: c.dueBy,
    },
    recordedSchema,
  )
  logger.warn('waffo chargeback recorded', { ...fieldsOf(event, c, row), stale: row.stale, created: row.created, closed: row.closed })
  return report(event, c, row)
}
