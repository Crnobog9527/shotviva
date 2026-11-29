import sharp from 'sharp'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { png } from '../../../tests/fakes/images'
import { createMemoryStore } from '../../../tests/fakes/memory-store'

const mocks = vi.hoisted(() => ({ shown: null as unknown }))
const shownImage = vi.fn(async () => mocks.shown)
vi.mock('./reads', () => ({ shownImage: () => shownImage() }))

const { imageVersionOf, parseImageQuery, renderGalleryImage, WRONG_VERSION } = await import('./image')
const { galleryVariantKey, galleryVariantVersion } = await import('./variants')

const OUTPUT = 'outputs/u/x.png'
const ID = '33333333-3333-4333-8333-333333333333'
const galleryKey = (width: 480 | 960, pool: 'free' | 'paid') => galleryVariantKey(OUTPUT, width, galleryVariantVersion({ creditPool: pool, unlockedAt: null }))
const noSuchKey = () => Object.assign(new Error('gone'), { name: 'NoSuchKey' })

// R2 says NoSuchKey for a missing object; the memory fake's message alone is not enough.
function r2Like() {
  const memory = createMemoryStore()
  const get = vi.fn(async (key: string) => {
    if (!memory.objects.has(key)) throw noSuchKey()
    return memory.store.get(key)
  })
  return { ...memory, store: { ...memory.store, get } }
}

function deps(store: ReturnType<typeof r2Like>['store']) {
  const tasks: (() => Promise<unknown>)[] = []
  return { deps: { store, defer: (task: () => Promise<unknown>) => tasks.push(task) }, runDeferred: () => Promise.all(tasks.map((task) => task())) }
}

beforeEach(() => {
  mocks.shown = null
  shownImage.mockClear()
})

describe('gallery image', () => {
  it('only takes exactly w=480 or w=960, so the query cannot bust the CDN', () => {
    const q = (s: string) => parseImageQuery(new URLSearchParams(s))
    expect(q('w=480')).toBe(480)
    expect(q('w=960')).toBe(960)
    for (const bad of ['', 'w=4000', 'w=480&x=1', 'w=480&w=960', 'w=0480', 'x=1']) expect(q(bad)).toBeNull()
  })


  it('is nothing for a work the gallery does not show, and for a file already gone', async () => {
    const r2 = r2Like()
    const { deps: d } = deps(r2.store)
    expect(await renderGalleryImage(d, ID, 480)).toBeNull()
    expect(r2.store.get).not.toHaveBeenCalled()
    mocks.shown = { outputKey: OUTPUT, creditPool: 'free', unlockedAt: null }
    expect(await renderGalleryImage(d, ID, 480)).toBeNull()
    r2.store.get.mockRejectedValueOnce(noSuchKey()).mockRejectedValueOnce(new Error('network'))
    await expect(renderGalleryImage(d, ID, 480)).rejects.toThrow('network')
  })

  it('serves the ready-made copy as is, without touching the original', async () => {
    const r2 = r2Like()
    const ready = new Uint8Array([1, 2, 3])
    r2.upload(galleryKey(960, 'free'), ready, 'image/webp')
    mocks.shown = { outputKey: OUTPUT, creditPool: 'free', unlockedAt: null }
    const { deps: d } = deps(r2.store)
    expect(await renderGalleryImage(d, ID, 960)).toEqual(ready)
    expect(r2.store.get).toHaveBeenCalledTimes(1)
    expect(r2.store.get).toHaveBeenCalledWith(galleryKey(960, 'free'))
  })

  it('without a copy, renders from the original and writes both copies after the response', async () => {
    const r2 = r2Like()
    r2.upload(OUTPUT, await png(1200, 1500), 'image/png')
    mocks.shown = { outputKey: OUTPUT, creditPool: 'paid', unlockedAt: null }
    const { deps: d, runDeferred } = deps(r2.store)
    const body = await renderGalleryImage(d, ID, 480)
    expect(await sharp(body!).metadata()).toMatchObject({ format: 'webp', width: 480 })
    expect(r2.objects.has(galleryKey(480, 'paid'))).toBe(false)
    await runDeferred()
    expect(r2.objects.get(galleryKey(480, 'paid'))?.body).toEqual(body)
    expect(await sharp(r2.objects.get(galleryKey(960, 'paid'))!.body).metadata()).toMatchObject({ format: 'webp', width: 960 })
    // The next miss reads the copy.
    expect(await renderGalleryImage(d, ID, 960)).toEqual(r2.objects.get(galleryKey(960, 'paid'))!.body)
  })

  it('does not write the copies when the work stopped being shown before the write', async () => {
    const r2 = r2Like()
    r2.upload(OUTPUT, await png(600, 600), 'image/png')
    mocks.shown = { outputKey: OUTPUT, creditPool: 'free', unlockedAt: null }
    const { deps: d, runDeferred } = deps(r2.store)
    expect(await renderGalleryImage(d, ID, 480)).not.toBeNull()
    mocks.shown = null // rejected while the response was on its way
    await runDeferred()
    expect([...r2.objects.keys()].filter((key) => key.includes('-gallery-'))).toEqual([])
  })

  it('falls back to the render when reading the copy fails for another reason', async () => {
    const r2 = r2Like()
    r2.upload(OUTPUT, await png(600, 600), 'image/png')
    mocks.shown = { outputKey: OUTPUT, creditPool: 'free', unlockedAt: null }
    r2.store.get.mockRejectedValueOnce(new Error('timeout'))
    const { deps: d } = deps(r2.store)
    expect(await sharp((await renderGalleryImage(d, ID, 480))!).metadata()).toMatchObject({ format: 'webp', width: 480 })
  })
})

// The copy version keys the CDN (an unlocked work gets a new URL, 2044); only the known values.
describe('gallery image version', () => {
  it('also takes v=v1, v=p2c or v=u1, once, and nothing else', () => {
    const q = (s: string) => parseImageQuery(new URLSearchParams(s))
    expect(q('w=480&v=p2c')).toBe(480)
    expect(q('v=v1&w=960')).toBe(960)
    expect(q('w=480&v=u1')).toBe(480)
    for (const bad of ['v=v1', 'w=480&v=p9', 'w=480&v=p1', 'w=480&v=v1&v=p2c', 'w=480&v=']) expect(q(bad)).toBeNull()
  })
})

// #1024 review: the u1 address is guessable. Asked before the unlock, it must not cache the marked
// copy under u1: a v that is not the work's copy today is refused, without reading any file.
describe('gallery image version check', () => {
  it('refuses a v the work is not served from, and serves the one it is', async () => {
    const r2 = r2Like()
    const ready = new Uint8Array([4])
    r2.upload(galleryKey(480, 'free'), ready, 'image/webp')
    mocks.shown = { outputKey: OUTPUT, creditPool: 'free', unlockedAt: null }
    const { deps: d } = deps(r2.store)
    for (const wrong of ['u1', 'v1'] as const) expect(await renderGalleryImage(d, ID, 480, wrong)).toBe(WRONG_VERSION)
    expect(r2.store.get).not.toHaveBeenCalled()
    expect(await renderGalleryImage(d, ID, 480, 'p2c')).toEqual(ready)
    // An older page's address without v is served as before.
    expect(await renderGalleryImage(d, ID, 480)).toEqual(ready)
  })

  it('moves an unlocked work to u1: its old p2c address is refused', async () => {
    mocks.shown = { outputKey: OUTPUT, creditPool: 'free', unlockedAt: '2026-11-29T00:00:00Z' }
    const { deps: d } = deps(r2Like().store)
    expect(await renderGalleryImage(d, ID, 480, 'p2c')).toBe(WRONG_VERSION)
  })

  it('reads v from an accepted query, null without one', () => {
    expect(imageVersionOf(new URLSearchParams('w=480&v=u1'))).toBe('u1')
    expect(imageVersionOf(new URLSearchParams('w=480'))).toBeNull()
  })
})
