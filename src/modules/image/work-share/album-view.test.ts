import { NextIntlClientProvider } from 'next-intl'
import { type ComponentProps, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { albumSrc } from './album-save'
import { AlbumPhoto } from './album-view'

const messages = { app: { workShare: { bulk: { albumCount: '{index} of {total}', albumRetry: 'Retry' } } } }
const ID = '11111111-1111-4111-8111-111111111111'
const tile = (single = false) =>
  renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: 'en', messages } as unknown as ComponentProps<typeof NextIntlClientProvider>, createElement(AlbumPhoto, { jobId: ID, index: 0, total: 4, single })))

it('a tile is one <img> whose src is the original file, made small by CSS only', () => {
  const html = tile()
  expect(html).toContain(`src="${albumSrc(ID)}"`)
  expect(albumSrc(ID)).toBe(`/api/files/${ID}`)
  expect(html).not.toContain('?download')
  expect(html).not.toContain('thumb')
  expect(html).not.toContain('background-image')
  expect(html).not.toContain('<canvas')
  expect(html.match(/<img/g)).toHaveLength(1)
})

it('nothing covers the picture and nothing turns the long-press menu off', () => {
  const html = tile()
  expect(html).not.toContain('pointer-events-none')
  expect(html).not.toContain('select-none')
  expect(html).not.toContain('touch-callout:none')
  expect(html).toContain('[-webkit-touch-callout:default]')
  // The only element inside the tile around the image is the tile itself.
  expect(html.replace(/^<link[^>]*>/, '')).toMatch(/^<li[^>]*><img [^>]*\/><\/li>$/)
})

it('a single work gets a larger tile than a grid tile', () => {
  expect(tile(true)).toContain('h-[min(40dvh,20rem)]')
  expect(tile()).toContain('aspect-square')
})
