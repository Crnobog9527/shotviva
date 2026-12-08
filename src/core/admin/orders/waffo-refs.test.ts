import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { UNFINISHED_COPY } from './unfinished-copy'
import { WaffoPaymentRefs, WaffoRefs } from './waffo-refs'

const render = (waffo: Parameters<typeof WaffoRefs>[0]['waffo']) => renderToStaticMarkup(createElement(WaffoRefs, { waffo }))

describe('Waffo references in the admin', () => {
  it('shows the searchable ids and both Waffo times in Beijing time', () => {
    const html = render({
      externalId: 'v2_abc',
      orders: [{ orderId: 'ORD_1', createdAt: '2026-12-07T13:54:00.000Z', closedAt: '2026-12-07T17:56:00.000Z', timedOut: true, payments: [{ id: 'PAY_1', status: 'canceled' }] }],
    })
    for (const text of ['v2_abc', 'ORD_1', 'PAY_1', '已关闭', 'Waffo 下单 2026-12-07 21:54', 'Waffo 关闭 2026-12-08 01:56', '超时关闭']) expect(html).toContain(text)
  })

  it('keeps the external id when Waffo has no order or cannot be asked', () => {
    expect(render({ externalId: 'v2_abc', orders: [] })).toContain(UNFINISHED_COPY.waffo.none)
    expect(render({ externalId: 'v2_abc', orders: null })).toContain(UNFINISHED_COPY.waffo.unavailable)
    expect(render({ externalId: 'v2_abc', orders: null })).toContain('v2_abc')
    expect(render(null)).toBe('')
  })

  it("shows a paid row's order and transaction ids", () => {
    const html = renderToStaticMarkup(createElement(WaffoPaymentRefs, { orderId: 'ORD_9', paymentId: 'PAY_9' }))
    expect(html).toContain('ORD_9')
    expect(html).toContain('PAY_9')
  })

  it('names our start time as the order time Waffo shows', () => {
    expect(UNFINISHED_COPY.columns.createdAt).toBe('下单时间')
    expect(UNFINISHED_COPY.waffoIntro).toContain('下单时间')
  })
})
