import type { ReactNode } from 'react'
import type { BatchInput, BatchResult } from '../promo-batch'

// One grant sheet as the table shows it; `detail` is the server-rendered full sheet with its
// single-sheet forms. open: pending and its month not over. voidable: granted, not voided, not expired.
export type PromoRow = {
  id: string
  fingerprint: string
  org: string
  period: string
  state: string
  open: boolean
  voidable: boolean
  base: number
  bonus: number
  clawback: number
  carry: number
  total: number
  expires: string
  time: string
  detail: ReactNode
}

export type BatchAction = (input: BatchInput) => Promise<BatchResult>
export type BatchMode = BatchInput['mode']
