import { NextIntlClientProvider } from 'next-intl'
import { createElement, type ComponentProps, type ComponentType, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { EditCases } from '../page-content'

import { EditCasesSection } from './edit-cases'
import { PhotoPair } from './photo-pair'

// The keys these blocks read (site/messages, which core may not import).
const messages = {
  en: { marketing: { home: { phone: 'Real phone photo', ai: 'AI' }, zoom: { open: 'View large: {label}' } } },
  zh: { marketing: { home: { phone: '真实手机照', ai: 'AI' }, zoom: { open: '查看大图：{label}' } } },
}

// The provider with its children passed as createElement's third argument.
const Provider = NextIntlClientProvider as ComponentType<Omit<ComponentProps<typeof NextIntlClientProvider>, 'children'>>

const render = (element: ReactElement, locale: 'en' | 'zh' = 'en') =>
  renderToStaticMarkup(createElement(Provider, { locale, timeZone: 'UTC', messages: messages[locale] }, element))

const room = { src: '/home/hotel-room-day-photo.webp', alt: 'A hotel room by day', width: 1280, height: 720 }
const result = { src: '/home/hotel-room-day-ai.webp', alt: 'The same room in soft light', width: 1280, height: 720 }
const dish = { src: '/cases/bag-phone.webp', alt: 'A bag on a table', width: 1080, height: 1350 }
const sizes = '(min-width: 1024px) 268px, (min-width: 768px) 320px, 50vw'
const zoomButtons = (html: string) => html.match(/<button[^>]*data-zoom="[^"]*"[^>]*>/g) ?? []

describe('case photo zoom buttons', () => {
  it('puts one labelled button on each plate of a case pair, grouped', () => {
    const html = render(createElement(PhotoPair, { before: room, after: result, size: 'lg', sizes, zoom: true }))
    expect(html).toContain('data-zoom-group=""')
    expect(zoomButtons(html)).toEqual([
      '<button type="button" class="mk-zbtn" data-zoom="/home/hotel-room-day-photo.webp" data-zoom-label="Real phone photo" aria-label="View large: Real phone photo">',
      '<button type="button" class="mk-zbtn" data-zoom="/home/hotel-room-day-ai.webp" data-zoom-label="AI" aria-label="View large: AI">',
    ])
  })

  it('labels them in Chinese on /zh', () => {
    const html = render(createElement(PhotoPair, { before: room, after: result, size: 'lg', sizes, zoom: true }), 'zh')
    expect(html).toContain('aria-label="查看大图：')
  })

  it('leaves template cards (decorative pairs) and pairs without zoom alone', () => {
    expect(zoomButtons(render(createElement(PhotoPair, { before: room, after: result, sizes, zoom: true, decorative: true })))).toEqual([])
    const plain = render(createElement(PhotoPair, { before: room, after: result, sizes }))
    expect(zoomButtons(plain)).toEqual([])
    expect(plain).not.toContain('data-zoom-group')
  })

  it('gives each edit case its before and after, under the page’s own labels', () => {
    const item = { title: 'Room', change: 'Light', before: room, after: result }
    const edits: EditCases = { heading: 'Cases', intro: 'Intro', labels: { before: 'Before', after: 'After', reference: 'Ref' }, items: [item, { ...item, title: 'Room 2' }] }
    const html = render(createElement(EditCasesSection, { edits, zoom: true }))
    expect(zoomButtons(html).map((button) => button.match(/data-zoom-label="([^"]*)"/)?.[1])).toEqual(['Before', 'After', 'Before', 'After'])
    expect(zoomButtons(render(createElement(EditCasesSection, { edits })))).toEqual([])
  })
})

describe('case photo sizes', () => {
  it('asks for a 16:9 photo at the width its 4:5 plate draws it, and a 4:5 photo at the plate’s', () => {
    const wide = render(createElement(PhotoPair, { before: room, after: result, sizes }))
    expect(wide).toContain('sizes="(min-width: 1024px) 596px, (min-width: 768px) 711px, 111vw"')
    const tall = render(createElement(PhotoPair, { before: dish, after: dish, sizes }))
    expect(tall).toContain(`sizes="${sizes}"`)
  })

  it('asks for a template card’s (showcase) photos at the card’s width: they are fitted, not cropped', () => {
    const card = render(createElement(PhotoPair, { before: room, after: result, sizes, showcase: true }))
    expect(card).not.toContain('111vw')
    expect(card.match(/sizes="([^"]*)"/g)?.every((attribute) => attribute === `sizes="${sizes}"`)).toBe(true)
  })
})
