import { formatBeijing } from '../shell/format'
import { UserLink } from '../users-ui/user-link'
import { usd } from './money'
import type { AdminCheckoutAttempt } from './unfinished'
import { UNFINISHED_COPY as COPY } from './unfinished-copy'
import { Facts, PvuvCell, StatusText } from './unfinished-table'
import { WaffoRefs } from './waffo-refs'

// Phones: one card per checkout, status beside the person, so nothing needs a sideways scroll.
export function UnfinishedCards({ rows }: { rows: AdminCheckoutAttempt[] }) {
  return (
    <ul className="grid gap-3 md:hidden" aria-label={COPY.title}>
      {rows.map((row) => (
        <li key={row.token} className="grid gap-2 rounded-lg border border-border p-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <UserLink userId={row.userId} title={row.contact || row.userId} className="block truncate">
                {row.contact || row.userId.slice(0, 8)}
              </UserLink>
              <Facts row={row} />
            </div>
            <div className="shrink-0 text-right text-xs">
              <StatusText row={row} />
            </div>
          </div>
          <p className="text-xs">
            <span className="font-mono">{row.productId}</span> · {usd.format(row.netCents / 100)} · {COPY.forms[row.form] ?? row.form}
            <span className="block text-muted-foreground">
              {COPY.channels[row.channel]} · {COPY.methods[row.method] ?? row.method}
            </span>
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {COPY.columns.createdAt} {formatBeijing(row.createdAt)} · {COPY.columns.sinceSignup} {COPY.sinceSignup(row.minutesFromSignup)}
          </p>
          {row.waffo ? (
            <div className="min-w-0 text-xs">
              <WaffoRefs waffo={row.waffo} />
            </div>
          ) : null}
          <div className="min-w-0 overflow-hidden">
            <PvuvCell row={row} />
          </div>
        </li>
      ))}
    </ul>
  )
}
