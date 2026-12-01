import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { batchPromo, BATCH_MAX } from './promo-batch'
import { BATCH_COPY as B } from './promo-batch-copy'
import { PROMO_COPY as P } from './promo-copy'

vi.mock('server-only', () => ({}))

const now = new Date('2026-12-05T00:00:00Z')
const fp = '0123456789abcdef0123456789abcdef'
const later = '2027-01-01T00:00:00Z'
type Row = { id: string; status: string; period: string; expires_at: string; voided_at: string | null; orgs: { name: string } }
const row = (id: string, status: string, extra: Partial<Row> = {}): Row =>
  ({ id, status, period: '2026-12', expires_at: later, voided_at: null, orgs: { name: 'Org ' + id }, ...extra })

// A database whose sheets read as `rows` and whose RPCs answer from `answers` by grant id.
function fakeDb(rows: Row[], answers: Record<string, { data: unknown; error: { message: string } | null }> = {}) {
  const rpc = vi.fn(async (_name: string, args: { p_input: { grant_id: string } }) => answers[args.p_input.grant_id] ?? { data: { applied: true }, error: null })
  const inFn = vi.fn(async () => ({ data: rows, error: null }))
  const db = { rpc, from: () => ({ select: () => ({ in: inFn }) }) } as unknown as SupabaseClient
  return { db, rpc, inFn }
}
const items = (...ids: string[]) => ids.map((grant_id) => ({ grant_id, fingerprint: fp }))

describe('batchPromo confirm', () => {
  it('confirms each pending sheet through the single-sheet RPC with its own fingerprint', async () => {
    const { db, rpc } = fakeDb([row('1', 'pending'), row('2', 'pending')])
    const result = await batchPromo(db, 'admin', { mode: 'confirm', items: items('1', '2') }, now)
    expect(result).toMatchObject({ ok: true, done: 2, skipped: 0, failed: 0 })
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(rpc).toHaveBeenNthCalledWith(1, 'admin_partner_promo_decide', { p_actor: 'admin', p_input: { grant_id: '1', decision: 'confirm', fingerprint: fp } })
  })

  it('skips sheets in the wrong state without calling the database for them', async () => {
    const { db, rpc } = fakeDb([
      row('1', 'granted'), row('2', 'rejected'), row('3', 'pending', { expires_at: '2026-12-01T00:00:00Z' }),
      row('4', 'granted', { voided_at: '2026-12-02T00:00:00Z' }), row('5', 'pending'),
    ])
    const result = await batchPromo(db, 'admin', { mode: 'confirm', items: items('1', '2', '3', '4', '5') }, now)
    expect(result).toMatchObject({ ok: true, done: 1, skipped: 4, failed: 0 })
    expect(rpc).toHaveBeenCalledTimes(1)
    if (!result.ok) throw new Error('unreachable')
    expect(result.lines[2].message).toBe(B.skip.expired)
    expect(result.lines[3].message).toBe(B.skip.voided)
  })

  it('reports a sheet another admin confirmed first as skipped, and a changed one as failed', async () => {
    const { db } = fakeDb([row('1', 'pending'), row('2', 'pending')], {
      '1': { data: { applied: false, reason: 'already' }, error: null },
      '2': { data: { applied: false, reason: 'changed' }, error: null },
    })
    const result = await batchPromo(db, 'admin', { mode: 'confirm', items: items('1', '2') }, now)
    if (!result.ok) throw new Error('unreachable')
    expect(result.lines.map((l) => [l.outcome, l.message])).toEqual([['skipped', P.answers.already], ['failed', P.answers.changed]])
  })

  it('sends a sheet named twice once', async () => {
    const { db, rpc } = fakeDb([row('1', 'pending')])
    await batchPromo(db, 'admin', { mode: 'confirm', items: items('1', '1') }, now)
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('keeps going past a refused or failing sheet and reports each', async () => {
    const { db, rpc } = fakeDb([row('1', 'pending'), row('2', 'pending'), row('3', 'pending')], {
      '1': { data: null, error: { message: 'PROMO_PARTNER_OFF' } },
      '2': { data: null, error: { message: 'boom' } },
    })
    const result = await batchPromo(db, 'admin', { mode: 'confirm', items: items('1', '2', '3', '9') }, now)
    expect(rpc).toHaveBeenCalledTimes(3)
    if (!result.ok) throw new Error('unreachable')
    expect(result.lines.map((l) => [l.outcome, l.message])).toEqual([
      ['failed', P.answers.partnerOff], ['failed', P.answers.failed], ['done', P.answers.granted], ['failed', P.answers.invalid],
    ])
  })
})

describe('batchPromo void', () => {
  it('rejects pending sheets and voids granted ones, each with the reason', async () => {
    const { db, rpc } = fakeDb([row('1', 'pending'), row('2', 'granted'), row('3', 'rejected')])
    const result = await batchPromo(db, 'admin', { mode: 'void', items: items('1', '2', '3'), reason: ' 重复计算 ' }, now)
    expect(result).toMatchObject({ ok: true, done: 2, skipped: 1, failed: 0 })
    expect(rpc).toHaveBeenCalledWith('admin_partner_promo_decide', { p_actor: 'admin', p_input: { grant_id: '1', decision: 'reject', note: '重复计算' } })
    expect(rpc).toHaveBeenCalledWith('admin_partner_promo_void', { p_actor: 'admin', p_input: { grant_id: '2', reason: '重复计算' } })
  })

  it('reports a granted sheet in the org pool as not voidable', async () => {
    const { db } = fakeDb([row('2', 'granted')], { '2': { data: null, error: { message: 'PROMO_GRANT_IN_ORG_POOL' } } })
    const result = await batchPromo(db, 'admin', { mode: 'void', items: items('2'), reason: 'x' }, now)
    expect(result).toMatchObject({ ok: true, failed: 1, lines: [{ message: P.answers.voidOrgPool }] })
  })

  it('needs a reason and checks the input before reading anything', async () => {
    const { db, rpc, inFn } = fakeDb([row('1', 'pending')])
    expect(await batchPromo(db, 'a', { mode: 'void', items: items('1'), reason: '  ' }, now)).toEqual({ ok: false, message: B.reasonMissing })
    expect(await batchPromo(db, 'a', { mode: 'send', items: items('1') }, now)).toEqual({ ok: false, message: P.answers.invalid })
    expect(await batchPromo(db, 'a', { mode: 'confirm', items: [] }, now)).toEqual({ ok: false, message: P.answers.invalid })
    expect(await batchPromo(db, 'a', { mode: 'confirm', items: [{ grant_id: '1', fingerprint: 'x' }] }, now)).toEqual({ ok: false, message: P.answers.invalid })
    const many = Array.from({ length: BATCH_MAX + 1 }, (_, i) => String(i + 1))
    expect(await batchPromo(db, 'a', { mode: 'confirm', items: items(...many) }, now)).toEqual({ ok: false, message: P.answers.invalid })
    expect(inFn).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })
})
