import type { AdminBadgeRow } from '@/core/footer-badges'

// The dialog edits strings; numbers are parsed on save. An empty size means "no size".
export type BadgeForm = {
  name: string
  linkUrl: string
  rel: string
  imageUrl: string
  imageWidth: string
  imageHeight: string
  altText: string
  sortOrder: string
  isEnabled: boolean
}

// A new badge goes after the last one.
export function emptyForm(rows: readonly AdminBadgeRow[]): BadgeForm {
  const last = rows.reduce((max, row) => Math.max(max, row.sort_order), 0)
  return {
    name: '',
    linkUrl: 'https://',
    rel: '',
    imageUrl: '',
    imageWidth: '',
    imageHeight: '',
    altText: '',
    sortOrder: String(last + 10),
    isEnabled: true,
  }
}

export function toForm(row: AdminBadgeRow): BadgeForm {
  return {
    name: row.name,
    linkUrl: row.link_url,
    rel: row.rel ?? '',
    imageUrl: row.image_url ?? '',
    imageWidth: row.image_width === null ? '' : String(row.image_width),
    imageHeight: row.image_height === null ? '' : String(row.image_height),
    altText: row.alt_text,
    sortOrder: String(row.sort_order),
    isEnabled: row.is_enabled,
  }
}

// Not a number stays NaN, which the server schema refuses with the size message.
const size = (value: string) => (value.trim() === '' ? null : Number(value))

export function toSaveInput(form: BadgeForm, id?: string) {
  return {
    ...(id ? { id } : {}),
    name: form.name,
    linkUrl: form.linkUrl,
    rel: form.rel,
    imageUrl: form.imageUrl,
    imageWidth: size(form.imageWidth),
    imageHeight: size(form.imageHeight),
    altText: form.altText,
    sortOrder: Number(form.sortOrder.trim() || '0'),
    isEnabled: form.isEnabled,
  }
}

// The footer preview of the form: only when the link and image look complete.
export function previewImage(form: BadgeForm): { src: string; width: number; height: number } | null {
  const width = Number(form.imageWidth)
  const height = Number(form.imageHeight)
  if (!form.imageUrl.startsWith('https://') || !(width > 0) || !(height > 0)) return null
  return { src: form.imageUrl, width, height }
}
