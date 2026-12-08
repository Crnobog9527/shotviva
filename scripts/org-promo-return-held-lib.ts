import { z } from 'zod'

// admin_org_promo_held (2058): one row per member still holding promotion credits.
export const heldRowSchema = z.object({
  org_id: z.uuid(), org_name: z.string(), org_status: z.string(), promo_pool_credits: z.coerce.number(),
  promo_expires_at: z.string().nullable(), user_id: z.uuid(), held: z.number(), free: z.number(), back: z.number(),
})
export type HeldRow = z.infer<typeof heldRowSchema>

export type HeldOrg = {
  orgId: string; orgName: string; orgStatus: string; pool: number; expiresAt: string | null; total: number
  members: { userId: string; held: number; free: number; back: number }[]
}

// The dry run per org, in the order the function returned them, with the total --apply must name.
export function summarizeHeld(rows: HeldRow[]): HeldOrg[] {
  const orgs = new Map<string, HeldOrg>()
  for (const r of rows) {
    const org = orgs.get(r.org_id) ?? { orgId: r.org_id, orgName: r.org_name, orgStatus: r.org_status, pool: r.promo_pool_credits, expiresAt: r.promo_expires_at, total: 0, members: [] }
    org.members.push({ userId: r.user_id, held: r.held, free: r.free, back: r.back })
    org.total += r.back
    orgs.set(r.org_id, org)
  }
  return [...orgs.values()]
}

// `<org-id>=<total>` pairs; anything else (or the same org twice) is refused before any call.
export function parseApplyArgs(args: string[]): { org: string; expected: number }[] {
  if (args.length === 0) throw new Error('--apply needs <org-id>=<total> for each org')
  const pairs = args.map((arg) => {
    const [org, total] = arg.split('=')
    const parsed = z.object({ org: z.uuid(), expected: z.coerce.number().int().min(0) }).safeParse({ org, expected: total })
    if (!parsed.success || total === undefined || total === '') throw new Error(`not <org-id>=<total>: ${arg}`)
    return parsed.data
  })
  if (new Set(pairs.map(p => p.org)).size !== pairs.length) throw new Error('an org is named twice')
  return pairs
}
