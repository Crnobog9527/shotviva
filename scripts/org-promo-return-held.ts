/**
 * Gives the promotion credits org members still hold from the old per-member allocation back to
 * their org's shared promotion pool (migration 2058, the Owner 2026-12-08: 「退回企业推广池」).
 * Run after the shared-pool code (2056) is live, so nothing hands credits out again.
 *
 *   pnpm org:promo-return-held                                    # dry run: every org, per member
 *   pnpm org:promo-return-held --apply <org-id>=<total> ...       # gives back
 *
 * The long form `pnpm tsx --env-file-if-exists=.env.local scripts/org-promo-return-held.ts ...` works
 * the same; env vars set on the command line win over .env.local.
 *
 * <total> is the org total the dry run printed and the control window / Owner approved: if a member
 * spent or got credits since, that org answers 'changed' and nothing is written (run the dry run
 * again). Safe to rerun: a done org answers 'already'. Only active orgs are listed and returned: a
 * suspended org answers 'skipped' and its members keep what they hold.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SHOTVIVA_IMPORT_ADMIN_ID (an admin's
 * profile id; pass it on the command line, do not store it). Production: only the control window
 * or the Owner runs --apply, after the dry-run amounts were shown.
 */
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { withDbTiers } from '../src/core/templates/db-resolution'
import { parseApplyArgs, summarizeHeld, heldRowSchema } from './org-promo-return-held-lib'

const env = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SHOTVIVA_IMPORT_ADMIN_ID: z.uuid(),
}).parse(process.env)

async function main() {
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false }, global: { fetch: withDbTiers() } })
  const actor = env.SHOTVIVA_IMPORT_ADMIN_ID
  const args = process.argv.slice(2)

  if (!args.includes('--apply')) {
    const { data, error } = await db.rpc('admin_org_promo_held', { p_actor: actor })
    if (error) throw new Error(error.message)
    const orgs = summarizeHeld(z.array(heldRowSchema).parse(data))
    for (const org of orgs) {
      console.log(`${org.orgName} (${org.orgId}, ${org.orgStatus}) 推广池 ${org.pool}，到期 ${org.expiresAt ?? '-'}，退回合计 ${org.total}`)
      for (const m of org.members) console.log(`  ${m.userId}  持有 ${m.held}  免费余额 ${m.free}  退回 ${m.back}`)
    }
    console.log(`共 ${orgs.length} 个企业，${orgs.reduce((n, o) => n + o.members.length, 0)} 个成员，退回 ${orgs.reduce((n, o) => n + o.total, 0)} 积分`)
    console.log('演练（dry run），未写入。执行：--apply ' + (orgs.map(o => `${o.orgId}=${o.total}`).join(' ') || '(无)'))
    return
  }
  let failed = false
  for (const { org, expected } of parseApplyArgs(args.filter(a => a !== '--apply'))) {
    const { data, error } = await db.rpc('admin_org_promo_return_held', { p_actor: actor, p_org: org, p_expected: expected })
    if (error) { failed = true; console.error(org, 'error', error.message); continue }
    console.log(org, JSON.stringify(data))
    if ((data as { applied?: boolean; reason?: string }).reason === 'changed') failed = true
  }
  console.log('已执行（apply）')
  if (failed) process.exitCode = 1
}

// No top-level await: the package is CommonJS, so tsx compiles this file to cjs.
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
