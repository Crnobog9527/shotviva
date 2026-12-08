import { describe, expect, it } from 'vitest'

import { parseApplyArgs, summarizeHeld } from './org-promo-return-held-lib'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const U1 = '00000000-0000-4000-8000-000000000001'
const U2 = '00000000-0000-4000-8000-000000000002'
const row = (org: string, user: string, held: number, back: number) => ({
  org_id: org, org_name: org === A ? 'Acme' : 'Beta', org_status: 'active', promo_pool_credits: 100, promo_expires_at: null,
  user_id: user, held, free: back, back,
})

describe('org promo return dry run', () => {
  it('groups members per org with the total --apply must name', () => {
    const orgs = summarizeHeld([row(A, U1, 300, 300), row(A, U2, 50, 20), row(B, U1, 10, 10)])
    expect(orgs.map(o => [o.orgId, o.total, o.members.length])).toEqual([[A, 320, 2], [B, 10, 1]])
  })
})

describe('org promo return apply arguments', () => {
  it('takes <org-id>=<total> pairs', () => {
    expect(parseApplyArgs([`${A}=320`, `${B}=0`])).toEqual([{ org: A, expected: 320 }, { org: B, expected: 0 }])
  })
  it.each([[[]], [['acme=1']], [[A]], [[`${A}=`]], [[`${A}=-1`]], [[`${A}=1.5`]], [[`${A}=1`, `${A}=2`]]])('refuses %j', (args) => {
    expect(() => parseApplyArgs(args)).toThrow()
  })
})
