'use client'

import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'

import type { CreditPool } from '@/core/billing/pools'

import type { SheetCredits } from './pool-sheet'

const PoolChoiceSheet = dynamic(() => import('./pool-sheet').then((m) => m.PoolChoiceSheet), { ssr: false })

type Options = { credits: SheetCredits; description: string; nested?: boolean; onStart(pool: CreditPool): void }

// Generate on a page with no tier picker in its dialog (the home bar, the poster editor), by the
// workspace's rule (ARCHITECTURE §6.1 「扣费规则」): one pool covers the run → start at once with it
// sent as the choice; both → the dialog asks, neither picked in advance. Anything else is not a
// state Generate can start from. The sheet's code loads on its first opening only.
export function usePoolAsk({ credits, description, nested = false, onStart }: Options) {
  const [open, setOpen] = useState(false)
  const [opening, setOpening] = useState(0)
  const confirmed = useRef(false)
  const { state } = credits
  const request = () => {
    if (state.kind !== 'generate') return
    if (state.pools.length === 1) return onStart(state.pools[0]!)
    confirmed.current = false
    setOpening((n) => n + 1)
    setOpen(true)
  }
  const confirm = (pool: CreditPool) => {
    if (confirmed.current) return
    confirmed.current = true
    setOpen(false)
    onStart(pool)
  }
  const dialog = opening === 0 ? null : <PoolChoiceSheet key={opening} open={open} onOpenChange={setOpen} description={description} credits={credits} nested={nested} onConfirm={confirm} />
  return { request, dialog }
}
