import type { SupabaseClient } from '@supabase/supabase-js'
import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'

import { batchPromo } from '@/core/affiliate/admin/promo-batch'
import { PROMO_COPY as P } from '@/core/affiliate/admin/promo-copy'
import { row } from './affiliate-fixtures'
import { connectAdmin, createUser } from './helpers'
import { adminActor, months, partner, promoPoolOf, run, sheet } from './partner-promo-fixtures'

vi.mock('server-only', () => ({}))

// Batch confirm / void of grant sheets (ARCHITECTURE §6.5 渠道商推广积分) against the real functions:
// the batch only calls the single-sheet RPCs, so a repeat (double submit, or a second admin after
// the first) grants nothing twice, wrong-state sheets are skipped, and a non-admin moves nothing.
// The test runs in one rolled-back transaction; the client below sends the batch's two kinds of
// database call (rpc, and the select of the sheets' states) over that same connection.
let db: Client
let actor: string
let m: Awaited<ReturnType<typeof months>>
beforeAll(async () => { db = await connectAdmin() })
beforeEach(async () => {
  await db.query('begin')
  actor = await adminActor(db)
  m = await months(db)
})
afterEach(async () => { await db.query('rollback') })
afterAll(async () => { await db.end() })

function viaPg(): SupabaseClient {
  const rpc = async (name: string, args: { p_actor: string; p_input: object }) => {
    await db.query('savepoint rpc')
    try {
      const r = await row(db, `select public.${name}($1,$2) as r`, [args.p_actor, args.p_input])
      await db.query('release savepoint rpc')
      return { data: r.r, error: null }
    } catch (error) {
      await db.query('rollback to savepoint rpc')
      return { data: null, error: { message: (error as Error).message } }
    }
  }
  const states = async (_column: string, ids: string[]) => ({
    error: null,
    data: (await db.query(`select g.id::text as id, g.status, g.period, to_json(g.expires_at)#>>'{}' as expires_at,
      to_json(g.voided_at)#>>'{}' as voided_at, json_build_object('name', o.name) as orgs
      from partner_promo_grants g join orgs o on o.id = g.org_id where g.id = any($1::bigint[])`, [ids])).rows,
  })
  return { rpc, from: () => ({ select: () => ({ in: states }) }) } as unknown as SupabaseClient
}

async function twoPendingSheets() {
  const a = await partner(db, actor)
  const b = await partner(db, actor)
  await run(db, m.current)
  return { a, b, sa: await sheet(db, a.orgId, m.current), sb: await sheet(db, b.orgId, m.current) }
}
const item = (s: { id: string; fingerprint: string }) => ({ grant_id: s.id, fingerprint: s.fingerprint })

it('grants each pending sheet once, however often the batch is sent and by whom', async () => {
  const { a, b, sa, sb } = await twoPendingSheets()
  const first = await batchPromo(viaPg(), actor, { mode: 'confirm', items: [item(sa), item(sb)] })
  expect(first).toMatchObject({ ok: true, done: 2, skipped: 0, failed: 0 })
  expect([await promoPoolOf(db, a.orgId), await promoPoolOf(db, b.orgId)]).toEqual([sa.total, sb.total])

  // The same click again (double submit), then a second admin with the page they opened before.
  const other = await adminActor(db)
  for (const who of [actor, other]) {
    const again = await batchPromo(viaPg(), who, { mode: 'confirm', items: [item(sa), item(sb)] })
    expect(again).toMatchObject({ ok: true, done: 0, skipped: 2, failed: 0 })
  }
  expect([await promoPoolOf(db, a.orgId), await promoPoolOf(db, b.orgId)]).toEqual([sa.total, sb.total])
  const { n } = await row(db, "select count(*)::int as n from org_credit_ledger where org_id=any($1::uuid[]) and kind='promo_grant'", [[a.orgId, b.orgId]])
  expect(n).toBe(2)
})

it('grants nothing from a stale page and nothing for a non-admin', async () => {
  const { a, sa, sb } = await twoPendingSheets()
  const stale = await batchPromo(viaPg(), actor, { mode: 'confirm', items: [{ grant_id: sa.id, fingerprint: 'f'.repeat(32) }] })
  expect(stale).toMatchObject({ ok: true, done: 0, failed: 1, lines: [{ message: P.answers.changed }] })
  const stranger = await createUser(db)
  const refused = await batchPromo(viaPg(), stranger, { mode: 'confirm', items: [item(sa), item(sb)] })
  expect(refused).toMatchObject({ ok: true, done: 0, failed: 2 })
  expect(await promoPoolOf(db, a.orgId)).toBe(0)
  expect((await sheet(db, a.orgId, m.current)).status).toBe('pending')
})

it('rejects pending sheets, refuses to void a sheet granted into the org pool, and repeats nothing', async () => {
  const { a, sa, sb } = await twoPendingSheets()
  await batchPromo(viaPg(), actor, { mode: 'confirm', items: [item(sa)] })
  const voided = await batchPromo(viaPg(), actor, { mode: 'void', items: [item(sa), item(sb)], reason: '测试批量' })
  expect(voided).toMatchObject({ ok: true, done: 1, failed: 1 })
  if (!voided.ok) throw new Error('unreachable')
  expect(voided.lines.find((l) => l.grant_id === sa.id)?.message).toBe(P.answers.voidOrgPool)
  expect(await row(db, 'select status, decision_note from partner_promo_grants where id=$1', [sb.id])).toEqual({ status: 'rejected', decision_note: '测试批量' })
  expect(await promoPoolOf(db, a.orgId)).toBe(sa.total)

  const again = await batchPromo(viaPg(), actor, { mode: 'void', items: [item(sb)], reason: '测试批量' })
  expect(again).toMatchObject({ ok: true, done: 0, skipped: 1 })
})
