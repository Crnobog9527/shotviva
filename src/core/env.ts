import 'server-only'
import { z } from 'zod'

import { alertsEnvShape } from './alerts/alerts-env'
import { sentryBuildEnvSchema } from './build-env'
import { previewHostsShape } from './preview-hosts'
import { logger } from './logger'
import { indexingEnvSchema } from './seo/indexing-env'
import { smsEnvShape } from './sms/sms-env'
import { assetsEnvShape, checkAssetsEnv } from './storage/assets-env'
import { checkWaffoEnv, waffoEnvShape } from './waffo-env'

const DEFAULT_CNY_PER_USD = 6.72
let rateWarned = false
function warnRejectedRate() {
  if (rateWarned) return
  rateWarned = true
  logger.warn('CNY_PER_USD is not a number between 1 and 20; using the default', { fallback: DEFAULT_CNY_PER_USD })
}

// `KEY=` lines in .env files arrive as '' — treat them as unset rather than invalid.
const blankAsUnset = (value: unknown) => (value === '' ? undefined : value)
const optionalSecret = z.preprocess(blankAsUnset, z.string().min(1).optional())

// Server-side variables. Later task cards add their keys here; nothing else
// in the codebase may read process.env directly (enforced by ESLint).
const serverEnvSchema = z.object({
  CRON_SECRET: optionalSecret,
  // The T93 sync workflow's call that expires the template catalogue cache after a sync
  // (/api/template-sync/revalidate). Production only; unset means the route answers 401.
  TEMPLATE_SYNC_REVALIDATE_SECRET: optionalSecret,
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Optional at parse time so `next build` runs without secrets; createAdminSupabase() requires it.
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  // Set by Vercel; dev-only pages (e.g. /generate/upload-test) 404 when it is 'production'.
  VERCEL_ENV: z.preprocess(blankAsUnset, z.enum(['production', 'preview', 'development']).optional()),
  // Test-site aliases answered on their own host (core/request-origin); preview only.
  ...previewHostsShape,
  // Cloudflare R2 (S3 API). One private bucket per environment (ARCHITECTURE §8.3);
  // optional at parse time, required by core/storage's r2Store().
  R2_ACCOUNT_ID: optionalSecret,
  R2_ACCESS_KEY_ID: optionalSecret,
  R2_SECRET_ACCESS_KEY: optionalSecret,
  R2_BUCKET: optionalSecret,
  // Public assets bucket for template covers only (ARCHITECTURE §8.3: shotviva-assets, preview
  // shotviva-assets-preview), same account and keys. Required by the admin cover upload.
  R2_PUBLIC_BUCKET: optionalSecret,
  // R2_PUBLIC_ORIGIN (the bucket's r2.dev origin, behind the site's /assets rewrite) and the cover
  // base URL; the origin is required when the base is the site's own /assets (T51).
  ...assetsEnvShape,
  // OpenAI image provider (modules/image/provider); the key is required on first use.
  OPENAI_API_KEY: optionalSecret,
  // Seedream recovery E (daily Ark reconciliation): a read-only IAM sub-user's access key, allowed
  // only Ark GetInferenceUsage, and the resource id (ApikeyID, not the key) of the production
  // Ark API key. All unset → the cron does nothing. Never logged.
  VOLC_ARK_USAGE_ACCESS_KEY_ID: optionalSecret,
  VOLC_ARK_USAGE_SECRET_ACCESS_KEY: optionalSecret,
  ARK_RECONCILE_APIKEY_ID: optionalSecret,
  // Seedream recovery D: a read-only IAM sub-user's key allowed only tls:SearchLogs on Ark's
  // ark-inference-log topic, and that topic's id. Any unset → failures refund at once as before.
  VOLC_TLS_ACCESS_KEY_ID: optionalSecret,
  VOLC_TLS_SECRET_ACCESS_KEY: optionalSecret,
  ARK_TLS_TOPIC_ID: optionalSecret,
  OPENAI_IMAGE_MODEL: z.preprocess(blankAsUnset, z.string().min(1).default('gpt-image-2.5-sunburst')),
  // Yuan per US dollar for providers that bill in CNY (Volcano Engine Ark, ARCHITECTURE §10.0):
  // their per-image list price is converted with this rate into cost_usd. Default: the PBOC
  // USD/CNY central parity of 2026-11-09 (6.7188), rounded. The Owner sets it per environment.
  // An unusable value ('6,72', 'abc', '0', ' ') falls back to the default with one warning: a typo
  // here must never take every server route down, only Ark's cost record is affected.
  CNY_PER_USD: z.preprocess(blankAsUnset, z.coerce.number().finite().min(1).max(20).default(DEFAULT_CNY_PER_USD))
    .catch(() => { warnRejectedRate(); return DEFAULT_CNY_PER_USD }),
  // OpenRouter management (provisioning) key, read-only use: /admin/costs reads OpenRouter's daily
  // billed usage with it (GET /api/v1/activity). Not the inference key in /admin/providers.
  // Unset → that section shows only our own recorded cost.
  OPENROUTER_MANAGEMENT_KEY: optionalSecret,
  // OpenAI Moderation API for public works (ARCHITECTURE §9 第 5 条, T108). Unset → OPENAI_API_KEY;
  // neither set → no automatic screen, so every public work waits for a person.
  OPENAI_MODERATION_API_KEY: optionalSecret,
  // Partner key Graylum sends as `Authorization: Bearer …` (ARCHITECTURE §14.3). A different
  // value per Vercel environment: `sv_live_…` in production, `sv_test_…` everywhere else
  // (core/partner/partner-auth.ts rejects the wrong kind). Unset → every partner call is 401.
  GRAYLUM_PARTNER_KEY: optionalSecret,
  // Stripe (T9, ARCHITECTURE §6.3). Test-mode keys everywhere but production; core/billing/stripe
  // refuses a live key outside production. Optional at parse time, required on first use.
  // Prices are found by lookup_key, so there are no Price id variables.
  STRIPE_SECRET_KEY: z.preprocess(blankAsUnset, z.string().regex(/^(sk|rk)_(test|live)_/).optional()),
  // Signing secret of the webhook endpoint registered for this environment (whsec_…).
  STRIPE_WEBHOOK_SECRET: z.preprocess(blankAsUnset, z.string().startsWith('whsec_').optional()),
  // Cards go through Managed Payments (Link is merchant of record). 'off' is the fallback until
  // Stripe approves Managed Payments on the live account: cards then use a plain Checkout.
  STRIPE_MANAGED_PAYMENTS: z.preprocess(blankAsUnset, z.enum(['on', 'off']).default('on')),
  // WeChat Pay beside Alipay on the wallet checkout (T73): Checkout params, the paywall / pricing
  // labels, the zh pricing FAQ and the legal copy all follow it. Off (unset) is the pre-T73 site,
  // Alipay alone; turn it on per environment once Stripe has approved WeChat Pay there.
  STRIPE_WECHAT_PAY: z.preprocess(blankAsUnset, z.enum(['on', 'off']).default('off')),
  // T82: Checkout's required Terms of Service box. Off until the Owner has set the Terms URL in
  // Stripe's public business details for that mode: without it Stripe refuses the session (400).
  STRIPE_TERMS_CONSENT: z.preprocess(blankAsUnset, z.enum(['on', 'off']).default('off')),
  // Switches the wishlist on for validation outside production (core/wishlist isWishlistEnabled).
  // Ignored when VERCEL_ENV is 'production', so it can never turn the feature on for real users.
  FEATURE_WISHLIST_PREVIEW: z.preprocess(blankAsUnset, z.enum(['on', 'off']).default('off')),
  // Share pages' images through the image CDN (core/work-share/share-image-host.ts). On only once
  // EdgeOne has its short-cache rule for /api/s/w/*; needs NEXT_PUBLIC_IMAGE_CDN_URL too.
  SHARE_IMAGES_VIA_CDN: z.preprocess(blankAsUnset, z.enum(['on', 'off']).default('off')),
  ...waffoEnvShape,
  // Phone sign-in (T63): the SMS adapter and the Send SMS hook secret (core/sms).
  ...smsEnvShape,
  // Owner business alerts to a Feishu group bot (T72, ARCHITECTURE §16.4); unset → none sent.
  ...alertsEnvShape,
  // /admin/analytics (T74, ARCHITECTURE §16.2a): a read-only PostHog personal API key with the
  // Query Read permission, and the project it reads. Both unset → the page asks to configure them.
  POSTHOG_PERSONAL_API_KEY: optionalSecret,
  POSTHOG_PROJECT_ID: z.preprocess(blankAsUnset, z.string().regex(/^\d+$/).optional()),
  // PVUV.ai crawler reporting (core/analytics/pvuv/crawler.ts, called from the proxy): the site id
  // and an ingest-only token ("Server reporting" scope: it can write crawler hits and read nothing).
  // Either unset → nothing is reported. Never NEXT_PUBLIC_: the token stays on the server.
  PVUV_SITE: z.preprocess(blankAsUnset, z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional()),
  PVUV_INGEST_TOKEN: optionalSecret,
  // A7s (https://a7s.ai) Stats API for /admin/analytics and the 工作台's traffic band: a workspace
  // read-only API key, and optionally the internal site id (st_…). Without the id it is looked up
  // once from /api/sites by the site's public key. Key unset → the traffic parts say A7s is not
  // connected; the database parts still show. Server only: never NEXT_PUBLIC_, never logged.
  A7S_API_KEY: optionalSecret,
  A7S_SITE_ID: z.preprocess(blankAsUnset, z.string().regex(/^st_[A-Za-z0-9_-]{1,64}$/).optional()),
  // Optional server-only Observability query access. The offline snapshot contains aggregates only.
  VERCEL_OBSERVABILITY_TOKEN: optionalSecret,
  VERCEL_OBSERVABILITY_PROJECT_ID: optionalSecret,
  VERCEL_OBSERVABILITY_TEAM_ID: optionalSecret,
  VERCEL_OBSERVABILITY_SNAPSHOT: optionalSecret,
  // hCaptcha's secret, the same one Supabase Auth holds (T86): the business inquiry form checks
  // its invisible token on our server when NEXT_PUBLIC_HCAPTCHA_SITEKEY is set too. Production with
  // the site key but no secret refuses every inquiry (core/inquiries/captcha captchaMode).
  HCAPTCHA_SECRET: optionalSecret,
  // Resend API key (D13): the email telling a ticket's author the Owner has replied
  // (core/support/reply-email). A sending-only key for shotviva.com; unset → no email, the reply
  // still goes through.
  RESEND_API_KEY: optionalSecret,
})
  .extend(sentryBuildEnvSchema.shape)
  // SITE_INDEXING: the pre-launch indexing switch (ARCHITECTURE §12.0), default off.
  .extend(indexingEnvSchema.shape)
  .superRefine(checkWaffoEnv)
  .superRefine(checkAssetsEnv)

export type ServerEnv = z.infer<typeof serverEnvSchema>

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse(source)
  if (!result.success) {
    // Report key names only; values may be secrets.
    const keys = result.error.issues.map((issue) => issue.path.join('.')).join(', ')
    throw new Error(`Invalid server environment: ${keys}`)
  }
  return result.data
}

let cached: ServerEnv | undefined

export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env)
  return cached
}

// Only the dispatch runner invokes this reader. A normal web deployment has no sync keys.
// What one dispatch syncs: template ids and/or whole series by slug (2026-11-12), each a list
// separated by commas or spaces; at least one of the two.
function syncSelection() {
  const selection = z.object({ ids: z.string().default(''), series: z.string().default('') })
    .refine((value) => value.ids.trim() !== '' || value.series.trim() !== '', 'nothing to sync')
  return selection.parse({ ids: process.env.SYNC_IDS || undefined, series: process.env.SYNC_SERIES || undefined })
}

// The template sync's dry run (2026-11-12): the preview project as both source and target, every
// write rolled back, so only the preview's service key is needed and no cover is copied.
export function templateSyncDryRunEnv() {
  return {
    ...syncSelection(),
    // Any number not used by a real run: the write's receipt check keys on it, and nothing is kept.
    runId: z.string().regex(/^\d+$/).parse(process.env.GITHUB_RUN_ID ?? String(Date.now())),
    serviceKey: z.string().min(1).parse(process.env.SYNC_PREVIEW_SERVICE_KEY),
    // A preview admin's profile id: the dry run checks 上下架 and 开放售卖 as that admin.
    actorId: z.uuid().parse(process.env.SYNC_ACTOR_ID),
    assetsBase: z.url({ protocol: /^https$/ }).transform((url) => url.replace(/\/+$/, '')).parse(process.env.SYNC_PREVIEW_ASSETS_BASE),
  }
}

// `to-preview` (2026-11-14): the reverse run, production read and the preview written; its 上下架
// and 开放售卖 changes are made as a preview admin (SYNC_PREVIEW_ACTOR_ID), the same keys otherwise.
export function templateSyncEnv(direction: 'to-production' | 'to-preview' = 'to-production') {
  const endpoint = z.object({
    serviceKey: z.string().min(1), accountId: z.string().regex(/^[0-9a-f]{32}$/),
    accessKeyId: z.string().min(1), secretAccessKey: z.string().min(1),
    base: z.url({ protocol: /^https$/ }).transform(url => url.replace(/\/+$/, '')),
  })
  function read(prefix: 'SYNC_PREVIEW_' | 'SYNC_PRODUCTION_', base: string | undefined) {
    return endpoint.parse({
      serviceKey: process.env[prefix + 'SERVICE_KEY'], accountId: process.env[prefix + 'R2_ACCOUNT_ID'],
      accessKeyId: process.env[prefix + 'R2_ACCESS_KEY_ID'], secretAccessKey: process.env[prefix + 'R2_SECRET_ACCESS_KEY'],
      base,
    })
  }
  return {
    ...syncSelection(),
    runId: z.string().regex(/^\d+$/).parse(process.env.GITHUB_RUN_ID),
    // The target's admin (profile id) that 上下架 and 开放售卖 changes are made and audited as.
    actorId: z.uuid().parse(direction === 'to-preview' ? process.env.SYNC_PREVIEW_ACTOR_ID : process.env.SYNC_PRODUCTION_ACTOR_ID),
    preview: read('SYNC_PREVIEW_', process.env.SYNC_PREVIEW_ASSETS_BASE),
    production: read('SYNC_PRODUCTION_', 'https://shotviva.com/assets'),
    productionPrivateBucket: syncPrivateBucket(process.env.SYNC_PRODUCTION_PRIVATE_BUCKET),
  }
}

// Production's private uploads bucket, for style references (2026-11-12): only the one production
// generates from, so a wrong name fails here instead of syncing references production never reads.
// Unset (or empty), only templates without style references can sync.
export const SYNC_PRODUCTION_PRIVATE_BUCKET = 'shotviva-production'
export function syncPrivateBucket(value: string | undefined) {
  return z.literal(SYNC_PRODUCTION_PRIVATE_BUCKET).optional().parse(value || undefined)
}
