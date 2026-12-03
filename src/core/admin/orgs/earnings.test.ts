import { describe, expect, it } from 'vitest'

import { cny, commissionState, commissionsHref, payoutState, payoutsHref, usd } from './earnings'

const account = '11111111-1111-4111-8111-111111111111'

describe('org earnings', () => {
  it('labels commission and statement states with the admin colours', () => {
    expect(commissionState('pending')).toEqual({ label: '待确认', tone: 'todo' })
    expect(commissionState('void')).toEqual({ label: '已作废', tone: 'idle' })
    expect(payoutState('due')).toEqual({ label: '待付款', tone: 'todo' })
    expect(payoutState('mystery')).toEqual({ label: 'mystery', tone: 'idle' })
  })

  it('formats money', () => {
    expect(usd(123456)).toBe('$1,234.56')
    expect(cny(9905)).toBe('¥99.05')
  })

  it('links to where the rows are acted on', () => {
    expect(commissionsHref(account)).toBe(`/admin/affiliates?tab=commissions&affiliate=${account}`)
    expect(payoutsHref(account)).toBe(`/admin/affiliates?tab=payouts&affiliate=${account}`)
  })
})
