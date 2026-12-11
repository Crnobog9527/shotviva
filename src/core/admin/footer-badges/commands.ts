import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { AppError } from '@/core/errors'
import { adminBadgeRowSchema, badgeInputSchema, type AdminBadgeRow, type BadgeInput } from '@/core/footer-badges'

import { FOOTER_BADGE_ERRORS } from './errors'

// /admin/footer-badges data (ARCHITECTURE §10「页脚徽章」). Service-role client only: the table
// refuses every client role. Each action is one database round trip.

const ADMIN_COLUMNS = 'id, name, link_url, rel, image_url, image_width, image_height, alt_text, sort_order, is_enabled, updated_at'

// The whole table: a handful of rows (the footer carries at most ten), so no paging.
const LIST_LIMIT = 100

const fail = (what: string, error: { message: string }): never => {
  throw new AppError('INTERNAL', `footer_badges ${what} failed`, { cause: new Error(error.message) })
}

export async function listFooterBadges(db: SupabaseClient): Promise<AdminBadgeRow[]> {
  const { data, error } = await db
    .from('footer_badges')
    .select(ADMIN_COLUMNS)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(LIST_LIMIT)
  if (error) fail('list', error)
  return adminBadgeRowSchema.array().parse(data)
}

function parseInput(input: unknown): BadgeInput {
  const parsed = badgeInputSchema.safeParse(input)
  if (parsed.success) return parsed.data
  const reason = parsed.error.issues[0]?.message
  const key = reason === 'url' || reason === 'rel' || reason === 'size' ? reason : 'input'
  throw new AppError('INVALID_INPUT', FOOTER_BADGE_ERRORS[key])
}

const toColumns = (input: BadgeInput, actorId: string) => ({
  name: input.name,
  link_url: input.linkUrl,
  rel: input.rel,
  image_url: input.imageUrl,
  image_width: input.imageWidth,
  image_height: input.imageHeight,
  alt_text: input.altText,
  sort_order: input.sortOrder,
  is_enabled: input.isEnabled,
  updated_by: actorId,
})

// Insert or update in one statement.
export async function saveFooterBadge(db: SupabaseClient, actorId: string, input: unknown): Promise<string> {
  const parsed = parseInput(input)
  const columns = toColumns(parsed, actorId)
  const { data, error } = parsed.id
    ? await db.from('footer_badges').update(columns).eq('id', parsed.id).select('id').maybeSingle()
    : await db.from('footer_badges').insert(columns).select('id').single()
  if (error) fail('save', error)
  if (!data) throw new AppError('NOT_FOUND', FOOTER_BADGE_ERRORS.notFound)
  return (data as { id: string }).id
}

const deleteInputSchema = z.object({ id: z.uuid() })

export async function deleteFooterBadge(db: SupabaseClient, input: unknown): Promise<void> {
  const parsed = deleteInputSchema.safeParse(input)
  if (!parsed.success) throw new AppError('INVALID_INPUT', FOOTER_BADGE_ERRORS.notFound)
  const { data, error } = await db.from('footer_badges').delete().eq('id', parsed.data.id).select('id')
  if (error) fail('delete', error)
  if (!data || data.length === 0) throw new AppError('NOT_FOUND', FOOTER_BADGE_ERRORS.notFound)
}
