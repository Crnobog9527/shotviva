import { describe, expect, it } from 'vitest'

import { MAX_UPLOAD_BYTES } from '@/core/storage/rules'

import { carriesFiles, opensPickerOnClick, sortDropped } from './drop-files'

const file = (type: string, size = 1000) => ({ type, size })

describe('sortDropped', () => {
  it('keeps JPG, PNG and WebP and names the rest', () => {
    const sorted = sortDropped([file('image/jpeg'), file('image/png'), file('image/webp'), file('image/heic'), file('application/pdf'), file('')], 10)
    expect(sorted.accepted).toHaveLength(3)
    expect(sorted.wrongType).toBe(3)
    expect(sorted.tooLarge).toBe(0)
    expect(sorted.over).toBe(0)
  })

  it('leaves out a photo over 20MB but takes one exactly at the limit', () => {
    const sorted = sortDropped([file('image/jpeg', MAX_UPLOAD_BYTES), file('image/jpeg', MAX_UPLOAD_BYTES + 1)], 10)
    expect(sorted.accepted).toHaveLength(1)
    expect(sorted.tooLarge).toBe(1)
  })

  it('Pro: 12 valid photos into an empty tray of 10 keeps the first 10', () => {
    const files = Array.from({ length: 12 }, (_, i) => ({ ...file('image/png'), i }))
    const sorted = sortDropped(files, 10)
    expect(sorted.accepted.map((f) => f.i)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(sorted.over).toBe(2)
  })

  it('counts only room that is left, and a full tray takes none', () => {
    expect(sortDropped([file('image/png'), file('image/png'), file('image/png')], 2)).toMatchObject({ over: 1 })
    expect(sortDropped([file('image/png')], 0)).toMatchObject({ accepted: [], over: 1 })
  })

  it('does not count a rejected file against the room', () => {
    const sorted = sortDropped([file('text/plain'), file('image/png'), file('image/png')], 2)
    expect(sorted).toMatchObject({ wrongType: 1, over: 0 })
    expect(sorted.accepted).toHaveLength(2)
  })

  it('Max: 30 photos fit', () => {
    expect(sortDropped(Array.from({ length: 31 }, () => file('image/webp')), 30)).toMatchObject({ over: 1 })
  })
})

describe('carriesFiles', () => {
  it('is true only for a drag of files', () => {
    expect(carriesFiles(['Files'])).toBe(true)
    expect(carriesFiles(['text/plain', 'text/uri-list'])).toBe(false)
    expect(carriesFiles(undefined)).toBe(false)
  })
})

describe('opensPickerOnClick', () => {
  it('opens on a mouse, not on a touch screen', () => {
    expect(opensPickerOnClick(true)).toBe(true)
    expect(opensPickerOnClick(false)).toBe(false)
  })
})
