import { beforeEach, describe, expect, it, vi } from 'vitest'

const spies = vi.hoisted(() => ({ lookup: vi.fn(), jobs: vi.fn(), warn: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('../users/lookup', () => ({ lookupUser: spies.lookup }))
vi.mock('@/core/jobs', () => ({ findJobIdsByRef: spies.jobs }))
vi.mock('@/core/logger', () => ({ logger: { warn: spies.warn } }))

const { searchAdmin } = await import('./search')

const USER = 'bbbbbbbb-0000-4000-8000-000000000002'
const ORG = 'cccccccc-0000-4000-8000-000000000003'

// A Supabase stand-in: every table read resolves to `rows[table]`; the user list RPC to `list`.
function fakeDb(rows: Record<string, unknown[] | Error>, list: unknown) {
  const read = (table: string) => {
    const result = rows[table] instanceof Error ? { data: null, error: { message: 'down' } } : { data: rows[table] ?? [], error: null }
    const chain: Record<string, unknown> = {}
    for (const name of ['select', 'eq', 'ilike', 'order', 'limit']) chain[name] = () => chain
    chain.then = (resolve: (value: unknown) => unknown) => resolve(result)
    return chain
  }
  return {
    from: read,
    rpc: async () => ({ data: list, error: null }),
    auth: { admin: { getUserById: async () => ({ data: { user: { email: 'cook@example.test' } } }) } },
  } as never
}

describe('searchAdmin', () => {
  beforeEach(() => vi.resetAllMocks())

  it('gathers people, orders, orgs and templates into groups', async () => {
    spies.lookup.mockResolvedValue({ kind: 'checkout', userId: USER, jobId: null })
    const db = fakeDb({ orgs: [{ id: ORG, name: '海岸餐饮', ref_code: 'SV-ABC123' }], templates: [{ id: 'hotpot-1', name: '火锅一号' }] }, { rows: [{ id: USER, email: 'cook@example.test', phone: null }] })
    const groups = await searchAdmin(db, 'cs_test_1')
    expect(groups.map((group) => group.kind)).toEqual(['user', 'order', 'org', 'template'])
    expect(groups[0]?.hits[0]).toMatchObject({ label: 'cook@example.test', userId: USER })
    expect(groups[1]?.hits[0]).toMatchObject({ label: '订单 cs_test_1', hint: 'cook@example.test', userId: USER })
    expect(groups[2]?.hits[0]).toMatchObject({ label: '海岸餐饮', href: `/admin/orgs/${ORG}`, userId: null })
    expect(groups[3]?.hits[0]).toMatchObject({ href: '/admin/templates?edit=hotpot-1' })
  })

  it('lists jobs by number on the jobs page', async () => {
    spies.lookup.mockResolvedValue(null)
    spies.jobs.mockResolvedValue([{ id: 'abcdef12-0000-4000-8000-000000000001', userId: USER }])
    const groups = await searchAdmin(fakeDb({}, { rows: [] }), 'abcdef12')
    expect(groups).toEqual([{ kind: 'job', label: '出图', hits: [expect.objectContaining({ href: '/admin/jobs?ref=abcdef12', userId: null })] }])
  })

  it('drops only the source that failed, and never logs the query', async () => {
    spies.lookup.mockRejectedValue(new Error('down'))
    const groups = await searchAdmin(fakeDb({ orgs: new Error('down'), templates: [{ id: 'hotpot-1', name: '火锅一号' }] }, { rows: [] }), 'secret@example.test')
    expect(groups.map((group) => group.kind)).toEqual(['template'])
    expect(spies.warn).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(spies.warn.mock.calls)).not.toContain('secret')
  })
})
