import { AD_SOURCES, hostPattern, PAID_MEDIUM, SOURCE_TABLE, tagPattern } from '../growth/source-table'

// One account's sign-up source (Owner 2026-12-14), from its own first touch (account_first_touch,
// 1546): the same keys and order as the growth page's classifier (growth/sources.ts sourceKey),
// applied in TypeScript to the stored row instead of a PostHog page view. A referring host that
// is one of the footer-badge directories (footer_badges, 1850) is named as that backlink.

export type TouchFacts = {
  landingPath: string
  referrerHost: string | null
  utmSource: string | null
  utmMedium: string | null
  // The landing's ?ref= is a real promoter's slug (affiliates.slug). Any other ?ref= value is a
  // tag like producthunt or toolify, read as the growth page reads it.
  promoter: boolean
}

const regex = (literal: string) => new RegExp(literal.slice(1, -1))
const TAGGED = SOURCE_TABLE.filter((def) => def.tags?.length).map((def) => ({ key: def.key, re: regex(tagPattern(def.tags!, def.bare)) }))
const HOSTED = SOURCE_TABLE.filter((def) => def.hosts?.length).map((def) => ({ key: def.key, re: regex(hostPattern(def)) }))
const PAID = new RegExp(PAID_MEDIUM)
// Our own pages, sign-in and checkout pages are not where someone came from (as growth/sources.ts).
const RETURNS = /^([a-z0-9-]+[.])*(shotviva[.]com|accounts[.]google[.]com|appleid[.]apple[.]com|checkout[.]stripe[.]com|pay[.]stripe[.]com|[a-z0-9-]*[.]?waffo[.][a-z.]+)$/

function queryOf(path: string): URLSearchParams {
  try {
    return new URL(path, 'https://shotviva.com').searchParams
  } catch {
    return new URLSearchParams()
  }
}

function adKey(query: URLSearchParams, utm: string, medium: string): string | null {
  const paid = PAID.test(medium)
  for (const ad of AD_SOURCES) {
    if (ad.key === 'ads:other') return paid ? ad.key : null
    if (ad.clickIds.some((id) => query.get(id))) return ad.key
    if (paid && ad.tags.length && regex(tagPattern(ad.tags)).test(utm)) return ad.key
  }
  return null
}

// A campaign tag, then a recognisable ?ref= value; undefined when neither names the source.
function taggedKey(utm: string, ref: string): string | undefined {
  if (utm) return TAGGED.find((def) => def.re.test(utm))?.key ?? 'other'
  return ref ? TAGGED.find((def) => def.re.test(ref))?.key : undefined
}

function referrerKey(host: string, ref: string): string {
  const hosted = host ? HOSTED.find((def) => def.re.test(host)) : undefined
  if (hosted) return hosted.key
  if (ref) return 'other'
  return !host || RETURNS.test(host) ? 'direct' : 'other'
}

export function sourceKeyOf(touch: TouchFacts): string {
  if (touch.promoter) return 'affiliate'
  const query = queryOf(touch.landingPath)
  const utm = (touch.utmSource ?? '').toLowerCase()
  const ref = (query.get('ref') ?? '').toLowerCase()
  return adKey(query, utm, (touch.utmMedium ?? '').toLowerCase()) ?? taggedKey(utm, ref) ?? referrerKey((touch.referrerHost ?? '').toLowerCase(), ref)
}

export type Backlink = { name: string; host: string }

const bare = (host: string) => host.toLowerCase().replace(/^www\./, '')

export function backlinkHostOf(linkUrl: string): string | null {
  try {
    return bare(new URL(linkUrl).hostname) || null
  } catch {
    return null
  }
}

// The footer-badge directory the visitor came from, if any (the host or one of its subdomains).
export function matchBacklink(referrerHost: string | null, backlinks: readonly Backlink[]): Backlink | null {
  if (!referrerHost) return null
  const host = bare(referrerHost)
  return backlinks.find((link) => host === link.host || host.endsWith(`.${link.host}`)) ?? null
}
