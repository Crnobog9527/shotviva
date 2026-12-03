import { describe, expect, it } from 'vitest'

import { grantPreview } from './grant-preview'

describe('grantPreview', () => {
  it('a to-the-account grant adds the typed credits', () => {
    expect(grantPreview({ kind: 'bank_grant', credits: '5000', packageCredits: null }, 1200)).toEqual({ ok: true, delta: 5000, after: 6200 })
  })

  it('an empty amount takes the package credits', () => {
    expect(grantPreview({ kind: 'bank_grant', credits: ' ', packageCredits: 3000 }, 0)).toEqual({ ok: true, delta: 3000, after: 3000 })
  })

  it('a to-the-account grant is never zero or negative', () => {
    expect(grantPreview({ kind: 'bank_grant', credits: '', packageCredits: null }, 10)).toMatchObject({ ok: false, why: 'amount' })
    expect(grantPreview({ kind: 'bank_grant', credits: '-5', packageCredits: null }, 10)).toMatchObject({ ok: false, why: 'amount' })
    expect(grantPreview({ kind: 'bank_grant', credits: '0', packageCredits: null }, 10)).toMatchObject({ ok: false, why: 'amount' })
    expect(grantPreview({ kind: 'bank_grant', credits: '1.5', packageCredits: null }, 10)).toMatchObject({ ok: false, why: 'amount' })
  })

  it('a correction may be negative but not zero, and ignores the package', () => {
    expect(grantPreview({ kind: 'admin_adjust', credits: '-300', packageCredits: 3000 }, 1000)).toEqual({ ok: true, delta: -300, after: 700 })
    expect(grantPreview({ kind: 'admin_adjust', credits: '', packageCredits: 3000 }, 1000)).toMatchObject({ ok: false, why: 'amount' })
    expect(grantPreview({ kind: 'admin_adjust', credits: '0', packageCredits: null }, 1000)).toMatchObject({ ok: false, why: 'amount' })
  })

  it('flags a correction that would take the pool below zero', () => {
    expect(grantPreview({ kind: 'admin_adjust', credits: '-1001', packageCredits: null }, 1000)).toEqual({ ok: false, why: 'negative', delta: -1001, after: -1 })
  })
})
