import type { ReactNode } from 'react'

import { cn } from '@/core/ui/cn'

// The admin's five status colours, each with one fixed meaning (DESIGN §7.1.7):
//   ok    done or running normally        启用、已发放、已付款
//   todo  waiting for the admin           待确认、待审核
//   idle  inactive or over                已停用、已过期、草稿
//   bad   failed or refused               失败、已封禁、已驳回
//   info  in progress, or a kind label    进行中、工作台、联盟
export type StatusTone = 'ok' | 'todo' | 'idle' | 'bad' | 'info'

// Tinted ground with the colour as text: on the dark admin every pair clears 4.5:1, and the
// label carries the meaning, so colour is never the only signal.
const TONES: Record<StatusTone, string> = {
  ok: 'bg-success-tint text-success',
  todo: 'bg-amber-400/15 text-amber-300',
  idle: 'bg-foreground/8 text-muted-foreground',
  bad: 'bg-destructive/15 text-destructive',
  info: 'bg-sky-400/15 text-sky-300',
}

export function StatusBadge({ tone, children, className }: { tone: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span data-tone={tone} className={cn('inline-flex w-fit shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>
      {children}
    </span>
  )
}
