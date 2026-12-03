import { z } from 'zod'

export const tabs = ['overview', 'applications', 'affiliates', 'commissions', 'payouts', 'attribution', 'settings', 'fees', 'promo', 'errors'] as const
export const dossierSections = ['commissions', 'bonuses', 'team', 'payouts', 'referrals', 'audit', 'adjustments'] as const
export const categories = ['pack', 'monthly', 'yearly'] as const
const blank = (value: unknown) => (value === '' ? undefined : value)
const optional = <T extends z.ZodType>(type: T) => z.preprocess(blank, type.optional())
const filter = z
  .object({
    tab: z.enum(tabs).default('overview'),
    review: optional(z.enum(['pending', 'rejected'])),
    q: optional(z.string().trim().max(254)),
    id: optional(z.uuid()),
    affiliate: optional(z.uuid()),
    status: optional(z.enum(['confirmed', 'pending', 'on_hold', 'void', 'paid', 'due', 'held'])),
    flag: optional(z.enum(['yes', 'no', 'paused'])),
    period: optional(z.iso.date()),
    from: optional(z.iso.date()),
    until: optional(z.iso.date()),
    section: optional(z.enum(dossierSections)),
    payment: optional(z.string().regex(/^[1-9]\d{0,17}$/)),
    commission: optional(z.string().regex(/^[1-9]\d{0,18}$/).refine((s) => s.length < 19 || s <= '9223372036854775807')),
    historyCursor: optional(z.string().min(1).max(400)),
    cursor: optional(z.string().min(1).max(400)),
    // The promo tab's grant sheets (ARCHITECTURE §6.5): month (default this month), state, page.
    month: optional(z.union([z.literal('all'), z.string().regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/)])),
    sheet: optional(z.enum(['pending', 'granted', 'rejected', 'lapsed', 'voided'])),
    page: optional(z.string().regex(/^[1-9][0-9]{0,3}$/)),
    // Whose settlement statements: enterprise accounts (企业客户 › 企业结算单) or personal ones
    // (联盟营销 › 结算单). Unset means both, as the member dossier and old export links expect.
    scope: optional(z.enum(['org', 'personal'])),
  })
  .refine((q) => !q.from || !q.until || q.from <= q.until)
export const parseFilters = (input: unknown) => filter.safeParse(input)
export type Filters = z.infer<typeof filter>
export const adminPath = '/admin/affiliates'
// The promotion grant sheets live under 企业客户 (Owner 2026-12-03): only orgs receive them, so the
// tab moved there. The `tab=promo` key and every filter key are unchanged.
export const promoPath = '/admin/orgs'
// The enterprise settlement statements are listed there too (Owner 2026-12-03), as `tab=payouts`.
export const orgPayoutsPath = '/admin/orgs'
export function href(query: Filters, base = adminPath) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value) search.set(key, value)
  // A directory search can contain contact details. Member URLs use the stable user ID alone.
  if (query.id && (query.tab === 'affiliates' || query.tab === 'applications')) search.delete('q')
  return base + '?' + search.toString()
}
export function endExclusive(day: string) {
  const date = new Date(day + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString()
}
