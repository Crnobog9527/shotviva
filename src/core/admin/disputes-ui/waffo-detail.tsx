import Link from 'next/link'

import type { DisputeRow, LiveDispute } from '@/core/billing/stripe'

import { DISPUTES_COPY as COPY } from '../disputes/copy'
import { DISPUTE_UI as UI } from './copy'
import { Fact, Header } from './dispute-detail'
import { toCard } from './view-model'

type Props = { row: DisputeRow; live: LiveDispute | null; now: Date }

// /admin/disputes/view?id=CHB_…: a Waffo case. Waffo takes the answer only in its Dashboard, so
// this page says what happened, what we did and what is left to do there; it has no actions.
export function WaffoDisputeDetail({ row, live, now }: Props) {
  const card = toCard({ ...row, live }, now)
  return (
    <div className="grid gap-4">
      <Link href="/admin/disputes" className="inline-block justify-self-start py-3 text-sm text-primary hover:underline sm:py-2">
        {COPY.back}
      </Link>
      <Header card={card} canSubmit={false} />
      <div className="grid gap-1 rounded-md bg-muted/50 px-3 py-2 text-sm">
        <p className="font-medium">{COPY.waffo.noRefund}</p>
        <p className="text-muted-foreground">{COPY.waffo.hint}</p>
      </div>
      <dl className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label={UI.facts.user}>
          {row.user_id ? (
            <Link href={`/admin/users/${row.user_id}`} className="inline-block py-1 text-primary hover:underline">
              {card.user}
            </Link>
          ) : (
            card.user
          )}
        </Fact>
        <Fact label={UI.facts.product}>{row.product_id ?? '—'}</Fact>
        <Fact label={UI.facts.due}>{card.due ?? '—'}</Fact>
        <Fact label={UI.facts.created}>{card.received}</Fact>
        <Fact label={COPY.waffo.caseId}>{row.stripe_dispute_id}</Fact>
        <Fact label={COPY.waffo.paymentId}>{row.stripe_charge_id}</Fact>
      </dl>
      <a href={COPY.waffo.url} target="_blank" rel="noopener noreferrer" className="inline-block justify-self-start py-3 text-sm text-primary hover:underline sm:py-2">
        {COPY.waffo.link}
      </a>
    </div>
  )
}
