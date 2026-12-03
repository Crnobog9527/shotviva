import Link from 'next/link'

import { formatBeijing } from '../shell/format'
import { OVERVIEW_COPY } from './copy'
import { readTodo } from './today-read'

const COPY = OVERVIEW_COPY.status
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 })

type Cell = { key: string; href: `/admin${string}`; label: string; value: string; alert: boolean }

function rate(window: { total: number; failed: number }): string {
  return window.total === 0 ? '—' : `${percent.format(window.failed / window.total)}（${window.failed}/${window.total}）`
}

// Not to-dos: failure rates, the last payment in, and which provider is live. They moved out of
// band ① (to-dos only) and sit with the business numbers (band ② takes them over in the next step).
export async function StatusStrip() {
  const todo = await readTodo()
  if (!todo) return null
  const cells: Cell[] = [
    { key: 'fail1h', href: '/admin/jobs?status=failed', label: COPY.fail1h, value: rate(todo.failures1h), alert: todo.failures1h.failed > 0 },
    { key: 'fail24h', href: '/admin/jobs?status=failed', label: COPY.fail24h, value: rate(todo.failures24h), alert: false },
    { key: 'purchase', href: '/admin/orders', label: COPY.lastPurchase, value: formatBeijing(todo.lastPurchaseAt) ?? COPY.never, alert: false },
    { key: 'provider', href: '/admin/providers', label: COPY.provider, value: todo.provider ? `${todo.provider.label} · ${todo.provider.model}` : COPY.noProvider, alert: !todo.provider },
  ]
  return (
    <section className="grid gap-2" aria-label={COPY.title}>
      <h2 className="text-sm font-semibold text-muted-foreground">{COPY.title}</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cells.map((cell) => (
          <Link key={cell.key} href={cell.href}
            className={`rounded-lg border p-3 transition-colors hover:bg-muted/50 ${cell.alert ? 'border-destructive/60' : 'border-border'}`}>
            <p className="text-xs text-muted-foreground">{cell.label}</p>
            <p className={`mt-1 font-mono text-sm font-semibold [overflow-wrap:anywhere] ${cell.alert ? 'text-destructive' : ''}`}>{cell.value}</p>
          </Link>
        ))}
      </div>
    </section>
  )
}
