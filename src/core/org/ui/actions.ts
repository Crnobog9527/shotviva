import type { ConsoleResult } from '../console/types'

// The server actions the enterprise block calls; app/ passes them in (core never imports app/).
export type OwnerActions = {
  deposit: (input: { requestId: string; credits: number }) => Promise<ConsoleResult<{ pool: number }>>
  allocate: (input: { requestId: string; member: string; credits: number }) => Promise<ConsoleResult<{ pool: number }>>
  setAllowance: (input: { member: string; allowance: number }) => Promise<ConsoleResult<{ allowance: number }>>
  // The monthly cap on the shared promotion pool (2056): null = no cap, 'default' = the org default.
  setPromoLimit: (input: { requestId: string; members: string[]; limit: number | null | 'default' }) => Promise<ConsoleResult<{ members: number }>>
  setDefaultPromoLimit: (input: { requestId: string; limit: number | null }) => Promise<ConsoleResult<{ limit: number | null }>>
  setDefaults: (input: { requestId: string; paid: number }) => Promise<ConsoleResult<{ paid: number }>>
  bulkSetAllowance: (input: { requestId: string; members: string[]; paid: number | 'default' }) => Promise<ConsoleResult<{ members: number }>>
  bulkGrant: (input: { requestId: string; members: string[]; kind: 'paid'; each: number }) => Promise<ConsoleResult<{ members: number; total: number; pool: number }>>
  pools: () => Promise<ConsoleResult<{ pool: number; promoPool: number }>>
  removeMember: (input: { requestId: string; member: string }) => Promise<ConsoleResult<{ reclaimed: number }>>
  resetInvite: () => Promise<ConsoleResult<{ token: string }>>
}

export type JoinAction = () => Promise<ConsoleResult>
