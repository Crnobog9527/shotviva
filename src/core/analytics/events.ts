import { z } from 'zod'

import { CREDIT_POOLS } from '../billing/pools'
import { MAX_BATCH_SIZE } from '../billing/tier-limits'
import { productIdSchema } from '../config/product-id'
import { INQUIRY_USES, MONTHLY_VOLUMES } from '../inquiries/summary-choices'
import { EDIT_SCOPES } from '../templates/edit-params'
import { IMAGE_SLOTS_MAX } from '../templates/image-slots'
import { UPLOAD_SIZE_BUCKETS } from './event-values'
import { NAV_TIMING_BUCKETS, NAV_TYPES, MAX_MS as NAV_MAX_MS } from './browser/nav-timing'
import { findPii } from './pii'
import { resolutionSchema } from '@/core/templates/db-resolution'

// The event dictionary of ARCHITECTURE §16.2. Names and properties are fixed; changing one
// is a [spec] PR first. Every schema is strict and only takes enums, numbers, booleans and
// slug-shaped ids, so free text (email, user copy, `note`, prompts, image URLs) cannot fit.

// Template ids, categories and error codes are all lowercase/uppercase slugs in the database.
const slug = z.string().regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/).max(64)
const errorCode = z.string().regex(/^[A-Z][A-Z0-9_]*$/).max(64)
// A page's route pattern without its language prefix: /pricing, /s/w/[id] (nav_timing).
const navRoute = z.string().regex(/^\/(?:(?:[a-z]+(?:-[a-z]+)*|\[id\])(?:\/(?:[a-z]+(?:-[a-z]+)*|\[id\]))*)?$/).max(160)
// A template toggle's key (templates.fields.toggles, T89).
const toggleKey = z.string().regex(/^[a-z][a-z0-9_]*$/).max(64)

export { categorySlug, UPLOAD_SIZE_BUCKETS, uploadSizeBucket } from './event-values'
export const RESOLUTIONS = ['1k', '2k', '4k'] as const
// watermark_download (T107): a free, watermarked photo was just downloaded or saved.
export const PAYWALL_TRIGGERS = ['insufficient_credits', 'pricing_page', 'account', 'graylum', 'tier_required', 'watermark_download'] as const
export const PRODUCT_TIERS = ['starter', 'pro', 'max', 'pack'] as const
export const PRODUCT_INTERVALS = ['month', 'year'] as const
export const CHECKOUT_FORMS = ['subscription', 'one_time'] as const
export const PAYMENT_CHANNELS = ['stripe', 'waffo'] as const
// `cn_card` is 中国银行卡, the zh pages' plain Stripe card route (T64, §6.3); `card` stays the
// Managed Payments card group. `purchase` records the method that paid: Alipay or WeChat Pay
// (T73), both offered on the one Stripe wallet checkout. `checkout_start` fires before the
// buyer has picked one on that page, so the Stripe wallet line starts as `alipay_or_wechat`;
// Waffo's wallet line is Alipay alone and starts as `alipay`.
export const PAYMENT_METHODS = ['card', 'alipay', 'wechat_pay', 'cn_card'] as const
export const CHECKOUT_START_METHODS = ['card', 'alipay', 'alipay_or_wechat', 'cn_card'] as const
export type CheckoutStartMethod = (typeof CHECKOUT_START_METHODS)[number]
// Where a `generate_refused` came from: the workspace (note or text fields), a photo edit, the
// partner API. Mirrors core/identity-guard IDENTITY_ENTRIES.
export const IDENTITY_SOURCES = ['workspace', 'edit', 'partner'] as const
export const CONTACT_SALES_PAGES = ['/pricing', '/zh/pricing'] as const
// T74 (ARCHITECTURE §16.2): where a template was looked at, and why an upload failed. Enums
// only, so a file name or an error message can never ride along.
export const TEMPLATE_VIEW_SURFACES = ['workspace', 'home_picker'] as const
// T83 (ARCHITECTURE §5.1b): where a template was saved or unsaved.
export const TEMPLATE_FAVORITE_SURFACES = ['create_card', 'create_dialog', 'home_picker'] as const
// T89 (ARCHITECTURE §16.2): a template toggle's confirm dialog and turning one off, and where.
export const TEMPLATE_TOGGLE_ACTIONS = ['confirm_shown', 'confirmed', 'cancelled', 'turned_off'] as const
export const TEMPLATE_TOGGLE_SURFACES = ['workspace', 'create_dialog', 'home'] as const
// T90: the new-version banner, shown by a version check or by a stale-build failure.
export const APP_UPDATE_ACTIONS = ['shown', 'refreshed', 'dismissed'] as const
export const APP_UPDATE_REASONS = ['version', 'error'] as const
// T108 (ARCHITECTURE §16.2): where 「一键复用」 was clicked, and why a work was reported.
export const GALLERY_REUSE_SURFACES = ['work', 'gallery'] as const
export const WORK_REPORT_REASONS = ['sexual', 'violence', 'hate', 'minor', 'privacy', 'ip', 'spam', 'other'] as const
// Template share links (Owner 2026-11-13): how a link left, and the share's own random id.
export const TEMPLATE_SHARE_METHODS = ['copy', 'native'] as const
export const shareIdSchema = z.string().regex(/^[a-z0-9]{8}$/)
// A template collection share link's id (ARCHITECTURE §5.1g).
const collectionIdSchema = z.string().regex(/^[a-z0-9]{12}$/)
// The referring site's host only (no path, no www.), never a full address.
const referrerHost = z.string().regex(/^(?!www\.)[a-z0-9.-]+$/).max(100)
export const UPLOAD_ERROR_REASONS = ['too_large', 'unsupported', 'ticket_failed', 'transfer_failed', 'unknown'] as const

const campaignCode = z.string().regex(/^[A-Z0-9]{4,20}$/)

const checkoutProps = {
  product_id: productIdSchema,
  tier: z.enum(PRODUCT_TIERS),
  // ARCHITECTURE §6.2: empty for credit packs.
  interval: z.enum(PRODUCT_INTERVALS).nullable(),
  form: z.enum(CHECKOUT_FORMS),
  channel: z.enum(PAYMENT_CHANNELS),
}

export const eventSchemas = {
  signup: z.strictObject({
    method: z.enum(['email', 'google', 'phone']), code_kind: z.enum(['invite', 'campaign']).nullable().optional(),
    // The template share link this browser opened before signing up (sv_share cookie), if any.
    share_template_id: slug.optional(), share_id: shareIdSchema.nullable().optional(),
    // The template collection link this browser opened before signing up (sv_tshare), if any.
    share_collection_id: collectionIdSchema.optional(),
    // ARCHITECTURE §16.5: the A/B variants this browser saw first, `<experiment>:<variant>` joined by ','.
    experiments: z.string().regex(/^\d+:\d+(,\d+:\d+)*$/).max(200).optional(),
  }),
  code_redeem: z.strictObject({
    kind: z.enum(['invite', 'campaign']).nullable(), code: campaignCode.optional(),
    context: z.enum(['signup', 'account', 'paywall']), status: slug, credits: z.number().int().nonnegative(),
    pool: z.enum(CREDIT_POOLS).nullable(), discount_percent: z.number().int().min(1).max(90).nullable(),
  }).refine((r) => !r.code || r.kind === 'campaign'),
  invite_reward: z.strictObject({ credits: z.number().int().positive(), product_id: productIdSchema }),
  invite_share: z.strictObject({ action: z.enum(['copy', 'share']), surface: z.literal('account') }),
  upload: z.strictObject({ size_bucket: z.enum(UPLOAD_SIZE_BUCKETS), compressed: z.boolean() }),
  generate: z.strictObject({
    template_id: slug,
    category: slug,
    resolution: resolutionSchema,
    credits_cost: z.number().int().positive(),
    credit_pool: z.enum(CREDIT_POOLS),
    status: z.enum(['succeeded', 'failed']),
    error_code: errorCode.nullable(),
    source: z.enum(['web', 'graylum']),
    duration_ms: z.number().int().nonnegative(),
    // Model name only (ARCHITECTURE §16.2); null for jobs written before T17.
    model: z.string().min(1).max(120).nullable(),
    // Photo edits only (ARCHITECTURE §5.2, T30): the range judged, or 'fallback'.
    edit_scope: z.enum(EDIT_SCOPES).nullable(),
    // Number of distinct templates across the retained cells.
    batch_templates: z.int().min(1).max(5).default(1),
    // Total retained cells, including this job; 1 for a single generation.
    batch_size: z.number().int().min(1).max(MAX_BATCH_SIZE),
    // The template's toggles as chosen (T89), key → on; {} for a template without any.
    toggles: z.record(toggleKey, z.boolean()).optional(),
    // A slot template's filled image slots (§5.1e), keys only, in send order; [] otherwise.
    slots_filled: z.array(toggleKey).max(IMAGE_SLOTS_MAX).optional(),
  }),
  // A request refused before charging (ARCHITECTURE §5.1a, T81): which entry, never the words.
  generate_refused: z.strictObject({ reason: z.enum(['identity_swap']), source: z.enum(IDENTITY_SOURCES) }),
  paywall_view: z.strictObject({ trigger: z.enum(PAYWALL_TRIGGERS) }),
  // T108: the public gallery. Never a work id, never a user's text.
  gallery_view: z.strictObject({ page: z.int().min(1).max(20) }),
  gallery_work_view: z.strictObject({ template_id: slug, category: slug }),
  gallery_reuse: z.strictObject({ template_id: slug, surface: z.enum(GALLERY_REUSE_SURFACES) }),
  work_report: z.strictObject({ reason: z.enum(WORK_REPORT_REASONS) }),
  // A move between pages inside the site (cn-nav-speed plan G, Owner 2026-12-10): click to the new
  // page settled. Routes are patterns with ids as [id] (browser/nav-timing.ts routePattern).
  nav_timing: z.strictObject({
    route: navRoute,
    from_route: navRoute,
    nav_type: z.enum(NAV_TYPES),
    ms: z.int().min(0).max(NAV_MAX_MS),
    bucket: z.enum(NAV_TIMING_BUCKETS),
    timed_out: z.boolean(),
  }),
  // The pricing page's "For business" Contact us (DESIGN §6.9 item 8, T37).
  contact_sales_click: z.strictObject({ page: z.enum(CONTACT_SALES_PAGES) }),
  // T86: the business inquiry form was stored. The volume band and uses only, never a contact.
  business_inquiry_submit: z.strictObject({
    volume: z.enum(MONTHLY_VOLUMES),
    uses: z.array(z.enum(INQUIRY_USES)).min(1).max(INQUIRY_USES.length),
  }),
  // `in_wechat`: the request came from WeChat's in-app browser (User-Agent MicroMessenger). The
  // paywall starts no checkout there (wechat_guide_view), so true means a page loaded before that;
  // unset on events from before the flag.
  checkout_start: z.strictObject({ ...checkoutProps, method: z.enum(CHECKOUT_START_METHODS),
    code: campaignCode.optional(), discount_percent: z.number().int().min(1).max(90).optional(), in_wechat: z.boolean().optional() }),
  // T74: the template workspace opened, or a template picked in the home generator's picker.
  template_view: z.strictObject({ template_id: slug, category: slug, surface: z.enum(TEMPLATE_VIEW_SURFACES) }),
  // Create's All (Owner 2026-11-12): 「查看全部」 on a category section, by root category key.
  catalogue_see_all: z.strictObject({ category: slug }),
  // T83: a template saved or unsaved (sent once the server has it, so a rolled-back tap is not counted).
  template_favorite: z.strictObject({
    template_id: slug,
    category: slug,
    action: z.enum(['add', 'remove']),
    surface: z.enum(TEMPLATE_FAVORITE_SURFACES),
  }),
  // Template share links (Owner 2026-11-13): the funnel from a shared link to a first photo.
  template_share: z.strictObject({ template_id: slug, category: slug, method: z.enum(TEMPLATE_SHARE_METHODS), share_id: shareIdSchema }),
  // ARCHITECTURE §16.5: a browser put on an A/B variant (new) or moved off an archived one
  // (`reassigned`); reported once per change, from the sv_exp cookie. Visitors per variant count these.
  experiment_exposure: z.strictObject({
    experiment_id: z.number().int().positive(), variant_id: z.number().int().positive(),
    first_variant_id: z.number().int().positive(), reassigned: z.boolean(),
  }),
  template_share_open: z.strictObject({ template_id: slug, share_id: shareIdSchema.nullable(), signed_in: z.boolean(), referrer_host: referrerHost.nullable() }),
  template_share_signup_start: z.strictObject({ template_id: slug, share_id: shareIdSchema.nullable() }),
  template_share_generate: z.strictObject({ template_id: slug, share_id: shareIdSchema.nullable() }),
  // Template collection share links (ARCHITECTURE §5.1g): a collection page seen (once the visitor
  // is known; `entries` its picks still live), and a signed-out visitor starting sign-up from one
  // of its templates.
  template_collection_open: z.strictObject({
    collection_id: collectionIdSchema, entries: z.number().int().min(1).max(50), signed_in: z.boolean(), referrer_host: referrerHost.nullable(),
  }),
  template_collection_signup_start: z.strictObject({ collection_id: collectionIdSchema, template_id: slug }),
  // T89: a toggle's confirm dialog shown, accepted or cancelled, or the toggle turned off.
  template_toggle: z.strictObject({
    template_id: slug,
    key: toggleKey,
    action: z.enum(TEMPLATE_TOGGLE_ACTIONS),
    surface: z.enum(TEMPLATE_TOGGLE_SURFACES),
  }),
  // The "open in your browser" guide shown for a picked payment method inside WeChat's browser,
  // where no checkout is started.
  wechat_guide_view: z.strictObject({ product_id: productIdSchema }),
  // T74: a product picked inside the paywall (a tier, a pack, or Monthly / Yearly moving the pick).
  paywall_select: z.strictObject({ product_id: productIdSchema, method: z.enum(PAYMENT_METHODS) }),
  // T74: the buyer came back from the hosted checkout without paying (Stripe's cancel_url).
  checkout_cancel: z.strictObject({ product_id: productIdSchema, method: z.enum(PAYMENT_METHODS) }),
  upload_error: z.strictObject({ reason: z.enum(UPLOAD_ERROR_REASONS) }),
  // 解锁原图 (ARCHITECTURE §6.2, 2044): the owner opened the unlock of a marked work (corner: a
  // personal free work, sample: an org promotion work), and the unlock that charged paid credits.
  unlock_click: z.strictObject({ mark: z.enum(['corner', 'sample']) }),
  unlock_paid: z.strictObject({ credits: z.number().int().positive() }),
  app_update_prompt: z.strictObject({ action: z.enum(APP_UPDATE_ACTIONS), reason: z.enum(APP_UPDATE_REASONS) }),
  purchase: z.strictObject({
    ...checkoutProps,
    method: z.enum(PAYMENT_METHODS),
    amount_usd: z.number().nonnegative(),
    code: campaignCode.optional(), amount_discount_usd: z.number().nonnegative().optional(),
    credits: z.number().int().nonnegative().optional(),
  }),
} as const

export type EventName = keyof typeof eventSchemas
export type EventProps<E extends EventName> = z.infer<(typeof eventSchemas)[E]>

// §16.2: money and credit events go out from the server so ad blockers cannot drop them.
export const SERVER_EVENTS = ['code_redeem', 'invite_reward', 'signup', 'generate', 'generate_refused', 'checkout_start', 'checkout_cancel', 'purchase', 'work_report', 'unlock_paid'] as const
export const BROWSER_EVENTS = [
  'invite_share',
  'upload',
  'upload_error',
  'unlock_click',
  'paywall_view',
  'paywall_select',
  'wechat_guide_view',
  'template_view',
  'catalogue_see_all',
  'template_favorite',
  'template_toggle',
  'contact_sales_click',
  'app_update_prompt',
  'business_inquiry_submit',
  'gallery_view',
  'gallery_work_view',
  'gallery_reuse',
  'template_share',
  'template_share_open',
  'experiment_exposure',
  'template_share_signup_start',
  'template_share_generate',
  'template_collection_open',
  'template_collection_signup_start',
  'nav_timing',
] as const
export type ServerEventName = (typeof SERVER_EVENTS)[number]
export type BrowserEventName = (typeof BROWSER_EVENTS)[number]

export type ValidatedEvent<E extends EventName> = { ok: true; props: EventProps<E> } | { ok: false; issues: string[] }

// Returns issue paths only, never the offending values (they may be the very PII we refuse).
export function validateEvent<E extends EventName>(event: E, props: unknown): ValidatedEvent<E> {
  const pii = findPii(props)
  if (pii.length > 0) return { ok: false, issues: pii }
  const result = eventSchemas[event].safeParse(props)
  if (result.success) return { ok: true, props: result.data as EventProps<E> }
  return { ok: false, issues: result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.code}`) }
}
