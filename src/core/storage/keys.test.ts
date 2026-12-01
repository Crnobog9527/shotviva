import { describe, expect, it } from 'vitest'

import { contentTypeOfKey, downloadVariantKeyFor, inputPreviewKeyFor, isKeptInputKey, isOwnInputKey, isStoreQrKey, keptInputKeyFor, newInputKey, newRequestImageKey, newStoreQrKey, outputKeyFor, protectedCopyKeyFor, workThumbKeyFor } from './keys'

const USER = '0b6f3f0e-5d1c-4c47-9a49-6a3f6f8d2e11'
const OTHER = '7d1e2c3b-0000-4000-8000-000000000000'

describe('storage keys', () => {
  it('puts inputs and outputs under the owner prefix', () => {
    expect(newInputKey(USER, 'image/jpeg')).toMatch(new RegExp(`^inputs/${USER}/[0-9a-f-]{36}\\.jpg$`))
    expect(newInputKey(USER, 'image/webp')).toMatch(/\.webp$/)
    expect(outputKeyFor(USER, 'job-1')).toBe(`outputs/${USER}/job-1.png`)
    // Under outputs/{user}/ so account deletion's prefix sweep takes it with the result.
    expect(inputPreviewKeyFor(USER, 'job-1')).toBe(`outputs/${USER}/job-1-input.webp`)
    expect(workThumbKeyFor(USER, 'job-1', null)).toBe(`outputs/${USER}/job-1-thumb.webp`)
    // A marked work's list copy is the protected one, its key naming the mark (2026-11-29: p2c / p2s).
    expect(workThumbKeyFor(USER, 'job-1', 'corner')).toBe(`outputs/${USER}/job-1-thumb-p2c.webp`)
    expect(workThumbKeyFor(USER, 'job-1', 'sample')).toBe(`outputs/${USER}/job-1-thumb-p2s.webp`)
    expect(newRequestImageKey(USER)).toMatch(new RegExp(`^requests/${USER}/[0-9a-f-]{36}\\.jpg$`))
  })

  it('accepts only the caller’s own server-shaped input keys', () => {
    const key = newInputKey(USER, 'image/png')
    expect(isOwnInputKey(USER, key)).toBe(true)
    expect(isOwnInputKey(OTHER, key)).toBe(false)
    expect(isOwnInputKey(USER, `outputs/${USER}/x.png`)).toBe(false)
    expect(isOwnInputKey(USER, `inputs/${USER}/../${OTHER}/a.jpg`)).toBe(false)
    expect(isOwnInputKey(USER, `inputs/${USER}/not-a-uuid.jpg`)).toBe(false)
  })

  it('keeps a job’s uploads under its own outputs/ slot, extension and all (T40)', () => {
    const job = '5c0d9a8e-1111-4222-8333-444455556666'
    const upload = newInputKey(USER, 'image/jpeg')
    const kept = keptInputKeyFor(USER, job, 1, upload)
    expect(kept).toBe(`outputs/${USER}/${job}-in-1.jpg`)
    expect(keptInputKeyFor(USER, job, 2, newInputKey(USER, 'image/png'))).toBe(`outputs/${USER}/${job}-in-2.png`)
    expect(isKeptInputKey(USER, job, kept)).toBe(true)
    expect(isKeptInputKey(OTHER, job, kept)).toBe(false)
    expect(isKeptInputKey(USER, '00000000-0000-4000-8000-000000000000', kept)).toBe(false)
    expect(isKeptInputKey(USER, job, `outputs/${USER}/${job}.png`)).toBe(false)
    expect(isKeptInputKey(USER, job, `outputs/${USER}/${job}-input.webp`)).toBe(false)
    expect(contentTypeOfKey(kept)).toBe('image/jpeg')
    expect(contentTypeOfKey('outputs/x/y.gif')).toBeNull()
  })
})

describe('store QR keys', () => {
  it('live under the owner\'s outputs/ prefix and are told apart from every other key', () => {
    const key = newStoreQrKey(USER, 'image/png')
    expect(key).toMatch(new RegExp(`^outputs/${USER}/store-qr-[0-9a-f-]{36}\\.png$`))
    expect(isStoreQrKey(USER, key)).toBe(true)
    expect(isStoreQrKey(OTHER, key)).toBe(false)
    expect(isStoreQrKey(USER, newInputKey(USER, 'image/png'))).toBe(false)
    expect(isOwnInputKey(USER, key)).toBe(false)
  })
})

describe('work tile keys', () => {
  it('keeps a free work\'s tile under its own key, and deletes every copy with the work', async () => {
    const { workThumbKeyFor, workTileKeyFor, workThumbKeysFor } = await import('./keys')
    expect(workTileKeyFor('u', 'j', null)).toBe('outputs/u/j-tile.webp')
    expect(workTileKeyFor('u', 'j', 'corner')).toBe('outputs/u/j-tile-p2c.webp')
    // An unlocked work's clean copies have their own tag (u1), never the plain clean keys, which an
    // old free work's corner-marked copy may still hold.
    expect(workThumbKeyFor('u', 'j', 'unlocked')).toBe('outputs/u/j-thumb-u1.webp')
    expect(workTileKeyFor('u', 'j', 'unlocked')).toBe('outputs/u/j-tile-u1.webp')
    expect(workThumbKeysFor('u', 'j')).toEqual(['outputs/u/j-thumb.webp', 'outputs/u/j-thumb-p2c.webp', 'outputs/u/j-thumb-p2s.webp', 'outputs/u/j-thumb-u1.webp', 'outputs/u/j-tile.webp', 'outputs/u/j-tile-p2c.webp', 'outputs/u/j-tile-p2s.webp', 'outputs/u/j-tile-u1.webp', 'outputs/u/j-thumb-p1.webp', 'outputs/u/j-tile-p1.webp'])
  })
})

describe('marked copies name their mark (2026-11-29)', () => {
  it('never lets a corner copy and a sample share a key', () => {
    expect(protectedCopyKeyFor('u', 'j', 'corner')).toBe('outputs/u/j-protected-p2c.jpg')
    expect(protectedCopyKeyFor('u', 'j', 'sample')).toBe('outputs/u/j-protected-p2s.jpg')
    expect(downloadVariantKeyFor('u', 'j', 'marked-white', 'corner')).not.toBe(downloadVariantKeyFor('u', 'j', 'marked-white', 'sample'))
    expect(() => downloadVariantKeyFor('u', 'j', 'marked')).toThrow()
  })
})
