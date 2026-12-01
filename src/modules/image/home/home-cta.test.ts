import { describe, expect, it } from 'vitest'

import type { Resolution } from '@/core/templates/output-options'

import { homeCta, homeTier, sheetState, type HomeViewer } from './home-cta'

const viewer = (free: number, paid: number, limit = 1): HomeViewer => ({ balance: { free, paid }, concurrency: { limit, runningIds: [] }, favoriteIds: [] })
const base = { cost: 2, tier: '1k', running: 0, needsCopy: false }
const paidTier = { ...base, tier: '2k' }

// DESIGN §6.9 item 9: the home bar charges the same way as the workspace.
describe('homeCta', () => {
  it('asks a signed-out visitor for a photo, then for an account; never for credits', () => {
    expect(homeCta({ ...base, viewer: null, photo: 'none' })).toEqual({ kind: 'pick-photo', cost: 2 })
    expect(homeCta({ ...base, viewer: null, photo: 'ready' })).toEqual({ kind: 'sign-up', cost: 2 })
  })

  it('allows an explicitly empty optional photo and still waits for a chosen upload', () => {
    const optional = { ...base, photoOptional: true, viewer: viewer(6, 0) }
    expect(homeCta({ ...optional, photo: 'none' })).toMatchObject({ kind: 'generate', pools: ['free'], count: 1 })
    expect(homeCta({ ...optional, viewer: null, photo: 'none' })).toEqual({ kind: 'sign-up', cost: 2 })
    expect(homeCta({ ...optional, photo: 'uploading' })).toEqual({ kind: 'uploading' })
    expect(homeCta({ ...optional, photo: 'error' })).toEqual({ kind: 'pick-photo', cost: 2 })
    expect(homeCta({ ...optional, photo: 'none', needsCopy: true })).toEqual({ kind: 'needs-copy' })
  })

  it('uses the free credits of a new account like the workspace does', () => {
    expect(homeCta({ ...base, viewer: viewer(6, 0), photo: 'ready' })).toMatchObject({ kind: 'generate', pools: ['free'], cost: 2 })
  })

  it('opens the paywall with the shortfall when the balance is too low, before asking for a photo', () => {
    expect(homeCta({ ...paidTier, viewer: viewer(0, 1), photo: 'none' })).toMatchObject({ kind: 'get-credits', needed: 1 })
  })

  it('asks for a photo, waits for the upload, then generates', () => {
    expect(homeCta({ ...paidTier, viewer: viewer(0, 10), photo: 'none' })).toEqual({ kind: 'pick-photo', cost: 2 })
    expect(homeCta({ ...paidTier, viewer: viewer(0, 10), photo: 'uploading' })).toEqual({ kind: 'uploading' })
    expect(homeCta({ ...paidTier, viewer: viewer(0, 10), photo: 'ready' })).toMatchObject({ kind: 'generate', pools: ['paid'] })
  })

  // Either pool pays any tier (2042): the bar no longer sends a free-only account to the paywall
  // at 2K, nor refuses paid credits at 1K.
  it('lets either pool pay at any tier, and lists both when both cover it', () => {
    expect(homeCta({ ...paidTier, viewer: viewer(200, 0), photo: 'ready' })).toMatchObject({ kind: 'generate', pools: ['free'], cost: 2 })
    expect(homeCta({ ...base, viewer: viewer(0, 10), photo: 'ready' })).toMatchObject({ kind: 'generate', pools: ['paid'] })
    expect(homeCta({ ...paidTier, viewer: viewer(10, 10), photo: 'ready' })).toMatchObject({ kind: 'generate', pools: ['paid', 'free'] })
  })

  it('spends an org member\'s org shares only, as the workspace does', () => {
    const member = { ...viewer(200, 200), poolChoice: { paid: 0, promo: 1, last: 'paid' as const } }
    expect(homeCta({ ...paidTier, viewer: member, photo: 'ready' })).toMatchObject({ kind: 'get-credits' })
    expect(homeCta({ ...paidTier, viewer: { ...member, poolChoice: { paid: 0, promo: 5, last: 'paid' as const } }, photo: 'ready' })).toMatchObject({ kind: 'generate', pools: ['free'] })
  })

  it('gives the generate dialog a workspace state for each of the bar\'s own kinds', () => {
    expect(sheetState({ kind: 'sign-up', cost: 2 })).toEqual({ kind: 'need-photo' })
    expect(sheetState({ kind: 'needs-copy' })).toEqual({ kind: 'need-copy' })
    expect(sheetState({ kind: 'no-template' })).toEqual({ kind: 'no-options' })
    expect(sheetState({ kind: 'generate', cost: 2, pools: ['free'], count: 1 })).toEqual({ kind: 'generate', cost: 2, pools: ['free'], count: 1 })
  })

  it('waits when the account already has as many photos developing as its tier allows', () => {
    expect(homeCta({ ...paidTier, viewer: viewer(0, 10), photo: 'ready', running: 1 })).toEqual({ kind: 'wait', limit: 1 })
  })

  it('sends templates that need text to the workspace, and says so when nothing is live', () => {
    expect(homeCta({ ...paidTier, viewer: viewer(0, 10), photo: 'ready', needsCopy: true })).toEqual({ kind: 'needs-copy' })
    expect(homeCta({ ...base, cost: null, viewer: null, photo: 'none' })).toEqual({ kind: 'no-template' })
  })
})

// A free-only account (a new signup's gift) on a template that sells no 1K (Owner 2026-11-30:
// 1K closed where it costs the same as 2K): the bar makes 2K on the free credits.
describe('homeTier', () => {
  const only2k = { resolutions: ['2k', '4k'] as Resolution[], aspectRatios: [], originalRatio: true }
  const both = { ...only2k, resolutions: ['1k', '2k', '4k'] as Resolution[] }
  const costs = { creditsCost: { '1k': 90, '2k': 90, '4k': 180 } }

  it('starts a free-only account on 2K and lets its free credits pay', () => {
    expect(homeTier(costs, only2k, { paid: 0, free: 200 })).toBe('2k')
    expect(homeCta({ ...paidTier, cost: 90, viewer: viewer(200, 0), photo: 'ready' })).toMatchObject({ kind: 'generate', pools: ['free'], cost: 90 })
  })

  it('keeps the workspace default where the template still sells 1K', () => {
    expect(homeTier(costs, both, { paid: 0, free: 200 })).toBe('1k')
    expect(homeTier(costs, both, { paid: 200, free: 0 })).toBe('2k')
  })

  it('never lands a signed-out visitor or a short account on a tier the template does not sell', () => {
    expect(homeTier(costs, only2k, null)).toBe('2k')
    expect(homeTier(costs, both, null)).toBe('1k')
    expect(homeTier(costs, only2k, { paid: 0, free: 10 })).toBe('2k')
  })
})
