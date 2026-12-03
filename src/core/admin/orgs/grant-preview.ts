// What a 线下到账 / 后台更正 would do to the paid pool, for the confirm dialog (DESIGN §7.1.4).
// Client-safe. Mirrors the checks grantOrg and admin_org_grant make (to-the-account grants are
// positive whole numbers or the package's credits; corrections are non-zero; the pool never goes
// below zero); the server still decides, this only shows the numbers before the click.

export type GrantKind = 'bank_grant' | 'admin_adjust'

export type GrantDraft = { kind: GrantKind; credits: string; packageCredits: number | null }

export type GrantPreview = { ok: true; delta: number; after: number } | { ok: false; why: 'amount' | 'negative'; delta: number; after: number }

function grantDelta(draft: GrantDraft): number | null {
  const raw = draft.credits.trim()
  if (draft.kind === 'admin_adjust') return /^-?\d{1,12}$/.test(raw) && Number(raw) !== 0 ? Number(raw) : null
  if (raw === '') return draft.packageCredits !== null && draft.packageCredits > 0 ? draft.packageCredits : null
  return /^\d{1,12}$/.test(raw) && Number(raw) > 0 ? Number(raw) : null
}

export function grantPreview(draft: GrantDraft, pool: number): GrantPreview {
  const delta = grantDelta(draft)
  if (delta === null) return { ok: false, why: 'amount', delta: 0, after: pool }
  const after = pool + delta
  return after < 0 ? { ok: false, why: 'negative', delta, after } : { ok: true, delta, after }
}
