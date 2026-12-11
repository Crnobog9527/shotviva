import { z } from 'zod'

// "Featured on" footer badges (ARCHITECTURE §10「页脚徽章」). The database checks the same
// shapes; this is the friendly first line and the read-side parse.

export const REL_TOKENS = ['noopener', 'noreferrer', 'nofollow', 'sponsored', 'ugc'] as const
export const NAME_MAX = 60
export const ALT_MAX = 120
export const URL_MAX = 500
export const IMAGE_SIDE_MAX = 1000

// https only, no userinfo, no backslash (browsers read "\" as "/", which can move the host).
export function isBadgeUrl(value: string): boolean {
  return value.length <= URL_MAX && !value.includes('\\') && /^https:\/\/[^\s/?#@]+([/?#]\S*)?$/.test(value)
}

const REL_PATTERN = new RegExp(`^(${REL_TOKENS.join('|')})( (${REL_TOKENS.join('|')}))*$`)
export const isBadgeRel = (value: string) => REL_PATTERN.test(value)

const emptyToNull = (value: string) => (value === '' ? null : value)
const side = z.number().int().min(1).max(IMAGE_SIDE_MAX)

export const badgeInputSchema = z
  .object({
    id: z.uuid().optional(),
    name: z.string().trim().min(1).max(NAME_MAX),
    linkUrl: z.string().trim().refine(isBadgeUrl, { message: 'url' }),
    rel: z
      .string()
      .trim()
      .transform((value) => emptyToNull(value.split(/\s+/).filter(Boolean).join(' ')))
      .refine((value) => value === null || isBadgeRel(value), { message: 'rel' }),
    imageUrl: z
      .string()
      .trim()
      .transform(emptyToNull)
      .refine((value) => value === null || isBadgeUrl(value), { message: 'url' }),
    imageWidth: side.nullable(),
    imageHeight: side.nullable(),
    altText: z.string().trim().min(1).max(ALT_MAX),
    sortOrder: z.number().int().min(-100_000).max(100_000),
    isEnabled: z.boolean(),
  })
  .refine((input) => (input.imageUrl === null) === (input.imageWidth === null && input.imageHeight === null), {
    message: 'size',
  })
  .refine((input) => (input.imageWidth === null) === (input.imageHeight === null), { message: 'size' })

export type BadgeInput = z.infer<typeof badgeInputSchema>

const publicFields = {
  id: z.uuid(),
  link_url: z.string(),
  rel: z.string().nullable(),
  image_url: z.string().nullable(),
  image_width: z.number().int().nullable(),
  image_height: z.number().int().nullable(),
  alt_text: z.string(),
}

export const footerBadgeRowSchema = z.object(publicFields)
export type FooterBadgeRow = z.infer<typeof footerBadgeRowSchema>

export const adminBadgeRowSchema = z.object({
  ...publicFields,
  name: z.string(),
  sort_order: z.number().int(),
  is_enabled: z.boolean(),
  updated_at: z.string(),
})
export type AdminBadgeRow = z.infer<typeof adminBadgeRowSchema>

// What the footer renders: one badge, already checked.
export type FooterBadge = {
  id: string
  href: string
  rel: string | null
  alt: string
  image: { src: string; width: number; height: number } | null
}

// A row that somehow breaks the rules (a hand edit) is dropped, never rendered.
export function toFooterBadge(row: FooterBadgeRow): FooterBadge | null {
  if (!isBadgeUrl(row.link_url)) return null
  if (row.rel !== null && !isBadgeRel(row.rel)) return null
  const hasImage = row.image_url !== null && isBadgeUrl(row.image_url) && row.image_width !== null && row.image_height !== null
  if (row.image_url !== null && !hasImage) return null
  return {
    id: row.id,
    href: row.link_url,
    rel: row.rel,
    alt: row.alt_text,
    image: hasImage ? { src: row.image_url as string, width: row.image_width as number, height: row.image_height as number } : null,
  }
}
