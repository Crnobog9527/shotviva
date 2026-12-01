import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { BULK_MAX } from '../templates/bulk-limit'
import { BulkBar } from './bulk-bar'

const noop = () => {}
const render = (count: number) => renderToStaticMarkup(createElement(BulkBar, {
  count, pending: false, onPublish: noop, onUnpublish: noop, onEdit: noop, onFeature: noop, featureLocked: false, onClear: noop,
}))
const disabledButtons = (html: string) => (html.match(/<button[^>]*disabled=""/g) ?? []).length

// The server takes at most BULK_MAX templates per bulk action; the bar stops a larger selection
// before anything is sent (2026-12-01: 415 ticked for 「不卖这一档」 failed only on save).
describe('BulkBar', () => {
  it('offers every action up to the limit', () => {
    const html = render(BULK_MAX)
    expect(disabledButtons(html)).toBe(0)
    expect(html).not.toContain('一次最多处理')
  })

  it('turns off every change over the limit and says to work in batches, keeping 取消选择', () => {
    const html = render(BULK_MAX + 1)
    expect(html).toContain(`一次最多处理 ${BULK_MAX} 个模板`)
    // 上架所选, 下架所选, 批量编辑…, 设为 / 取消首页精选: off. 取消选择: on.
    expect(disabledButtons(html)).toBe(5)
    expect(html).toMatch(/<button[^>]*>取消选择<\/button>/)
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>取消选择/)
  })
})
