import 'server-only'

import { z } from 'zod'

import { readWaffoGraphql } from '../waffo/client'
import { toCents } from '../waffo/payment-facts'

// F4 (ARCHITECTURE §6.2 订单手续费, F1 §3): Waffo's real fee for one payment (PAY_…) or one refund
// (REF_…), GraphQL `settlementInfo.feeAmount`. It only exists once the item has settled (about ten
// days after it happened; `settlementInfo` is null until then). Read-only.
// `feeAmount` is in the currency the provider charged it in: WeChat Pay orders run through HKD, and
// a refund with no fee has an empty `feeCurrency`. `feeAmountSettlement` is the same fee in
// `settlementCurrency`, what Waffo actually takes from our USD balance, so that one is read first.

const money = z.string().regex(/^-?\d{1,9}(\.\d{1,2})?$/)
const settlementSchema = z
  .object({
    feeAmount: money, feeCurrency: z.string().nullable(),
    feeAmountSettlement: money.nullable(), settlementCurrency: z.string().nullable(),
    orderAmount: money.nullable(), orderCurrency: z.string().nullable(), orderAmountSettlement: money.nullable(),
    settledAt: z.string().nullable().optional(),
  })
  .nullable()
const itemSchema = z.object({ id: z.string(), settlementInfo: settlementSchema }).nullable()

export type WaffoSettlement = { feeCents: number; currency: string; settledAt: string | null }

// null: not settled yet (or Waffo has no such item).
export type WaffoSettlementApi = {
  payment(paymentId: string): Promise<WaffoSettlement | null>
  refund(refundId: string): Promise<WaffoSettlement | null>
}

const FIELDS = 'id settlementInfo{ feeAmount feeCurrency feeAmountSettlement settlementCurrency orderAmount orderCurrency orderAmountSettlement settledAt }'
const PAYMENT_QUERY = `query($id:String!){ item: payment(id:$id){ ${FIELDS} } }`
const REFUND_QUERY = `query($id:String!){ item: refund(id:$id){ ${FIELDS} } }`

type Info = NonNullable<z.infer<typeof settlementSchema>>

const signedCents = (amount: string) => (amount.startsWith('-') ? -toCents(amount.slice(1)) : toCents(amount))
const isUsd = (currency: string | null) => currency?.toLowerCase() === 'usd'

// The fee in USD, only ever from Waffo's own figures: as settled; as charged; or, for an item
// settled in another currency, at the rate Waffo settled that same USD order. null: none of them.
function usdFeeCents(info: Info): number | null {
  if (isUsd(info.settlementCurrency) && info.feeAmountSettlement !== null) return signedCents(info.feeAmountSettlement)
  if (isUsd(info.feeCurrency)) return signedCents(info.feeAmount)
  if (!isUsd(info.orderCurrency) || !info.settlementCurrency || info.feeAmountSettlement === null) return null
  const settledOrder = signedCents(info.orderAmountSettlement ?? '0')
  if (settledOrder === 0 || info.orderAmount === null) return null
  return Math.round((signedCents(info.feeAmountSettlement) * signedCents(info.orderAmount)) / settledOrder)
}

// The currencies that could not be read as USD, for the reconciliation's warn log.
const currenciesOf = (info: Info) => [info.feeCurrency, info.settlementCurrency, info.orderCurrency].map(c => (c || 'none').toLowerCase().slice(0, 8)).join('/')

function settlementOf(data: unknown): WaffoSettlement | null {
  const parsed = z.object({ item: itemSchema }).safeParse(data)
  if (!parsed.success) throw new Error('Waffo settlement answered an unexpected shape')
  const info = parsed.data.item?.settlementInfo
  if (!info) return null
  const usd = usdFeeCents(info)
  return { feeCents: usd ?? signedCents(info.feeAmount), currency: usd === null ? currenciesOf(info) : 'usd', settledAt: info.settledAt ?? null }
}

export function waffoSettlementApi(request: typeof fetch = fetch): WaffoSettlementApi {
  return {
    payment: async (id) => settlementOf(await readWaffoGraphql(PAYMENT_QUERY, { id }, request)),
    refund: async (id) => settlementOf(await readWaffoGraphql(REFUND_QUERY, { id }, request)),
  }
}
