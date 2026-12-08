import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/core/analytics/browser', () => ({ captureError: vi.fn() }))

import { captureError } from '@/core/analytics/browser'

import { USERS_COPY } from './copy'
import { DialogBoundary } from './dialog-boundary'

const COPY = USERS_COPY.dialog

describe('DialogBoundary', () => {
  it('shows its children while nothing failed', () => {
    const html = renderToStaticMarkup(createElement(DialogBoundary, { message: COPY.tabFailed }, createElement('p', null, '积分流水')))
    expect(html).toBe('<p>积分流水</p>')
  })

  it('turns a failure into an inline message with 重试, inside the dialog, and reports it', () => {
    expect(DialogBoundary.getDerivedStateFromError()).toEqual({ failed: true })
    const boundary = new DialogBoundary({ message: COPY.tabFailed, children: null })
    boundary.componentDidCatch(new TypeError('i is not a function'))
    expect(captureError).toHaveBeenCalledOnce()
    boundary.state = { failed: true }
    const html = renderToStaticMarkup(boundary.render())
    expect(html).toContain('role="alert"')
    expect(html).toContain(COPY.tabFailed)
    expect(html).toContain(COPY.retry)
    expect(html).not.toContain(COPY.close)
  })

  it('offers 关闭 and its frame for the whole dialog', () => {
    const boundary = new DialogBoundary({ message: COPY.dialogFailed, onClose: () => {}, frame: (node) => createElement('section', null, node), children: null })
    boundary.state = { failed: true }
    const html = renderToStaticMarkup(boundary.render())
    expect(html.startsWith('<section>')).toBe(true)
    expect(html).toContain(COPY.dialogFailed)
    expect(html).toContain(COPY.close)
  })
})
