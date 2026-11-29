import 'server-only'

import { z } from 'zod'

import { callRpc, type RpcClient } from '../billing/rpc'
import { AppError } from '../errors'

// 解锁原图 (ARCHITECTURE §6.2, 2044): the owner pays the work's own price in paid credits, once, and
// the same picture is served clean from then on. The database decides everything: whose work it
// is, which paid credits pay (the org's paid share for an org work, the owner's own for a personal
// one), and that a second call charges nothing.
const result = z.object({ applied: z.boolean(), unlocked_at: z.string(), credits: z.number().int() })
export type UnlockResult = z.infer<typeof result>

export async function unlockWork(client: RpcClient, req: { userId: string; jobId: string }): Promise<UnlockResult> {
  if (!z.uuid().safeParse(req.jobId).success) throw new AppError('NOT_FOUND', 'Not found')
  return callRpc(client, 'unlock_work', { p_user_id: req.userId, p_job_id: req.jobId }, result)
}
