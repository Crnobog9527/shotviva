import 'server-only'

import { z } from 'zod'

import { toRpcError, type RpcClient } from '../billing/rpc'
import { AppError } from '../errors'

// 解锁原图 (ARCHITECTURE §6.2, 2044): the owner pays the work's own price in paid credits, once, and
// the same picture is served clean from then on. The database decides everything: whose work it
// is, which paid credits pay (the org's paid share for an org work, the owner's own for a personal
// one), and that a second call charges nothing.
const result = z.object({ applied: z.boolean(), unlocked_at: z.string(), credits: z.number().int() })
export type UnlockResult = z.infer<typeof result>

export async function unlockWork(client: RpcClient, req: { userId: string; jobId: string }): Promise<UnlockResult> {
  if (!z.uuid().safeParse(req.jobId).success) throw new AppError('NOT_FOUND', 'Not found')
  const { data, error } = await client.rpc('unlock_work', { p_user_id: req.userId, p_job_id: req.jobId })
  // unlock_work's own refusals; the rest map as for every RPC (credits short → 402, banned → 403).
  if (error?.message === 'NOT_FOUND') throw new AppError('NOT_FOUND', 'Not found')
  if (error?.message === 'UNLOCK_UNAVAILABLE') throw new AppError('FORBIDDEN', 'UNLOCK_UNAVAILABLE')
  if (error) throw toRpcError('unlock_work', error)
  const parsed = result.safeParse(data)
  if (!parsed.success) throw new AppError('INTERNAL', 'rpc unlock_work returned an unexpected shape', { cause: parsed.error })
  return parsed.data
}
