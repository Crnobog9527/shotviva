import { describe, expect, it } from 'vitest'

import { pack, seededRewards } from '../../../tests/t94-config'

import { BROWSER_EVENTS, categorySlug, eventSchemas, SERVER_EVENTS, uploadSizeBucket, validateEvent, type EventName } from './events'

const generate = {
  template_id: 'ramen-studio',
  category: 'food',
  resolution: '1k',
  credits_cost: 2,
  credit_pool: 'paid',
  status: 'failed',
  error_code: 'PROVIDER_TIMEOUT',
  source: 'graylum',
  duration_ms: 31_250,
  model: 'gpt-image-2.6',
  edit_scope: null,
  batch_size: 1,
} as const

const checkout = {
  product_id: 'starter_monthly',
  tier: 'starter',
  interval: 'month',
  form: 'subscription',
  channel: 'stripe',
  method: 'card',
} as const

const valid: { [E in EventName]: unknown } = {
  code_redeem: { kind: 'invite', context: 'signup', status: 'ok', credits: seededRewards.inviteeCredits, pool: 'free', discount_percent: null },
  invite_reward: { credits: seededRewards.inviterCredits, product_id: pack.id },
  invite_share: { action: 'copy', surface: 'account' },
  signup: { method: 'google' },
  experiment_exposure: { experiment_id: 3, variant_id: 7, first_variant_id: 7, reassigned: false },
  upload: { size_bucket: '1-5MB', compressed: true },
  generate,
  generate_refused: { reason: 'identity_swap', source: 'partner' },
  paywall_view: { trigger: 'insufficient_credits' },
  nav_timing: { route: '/s/w/[id]', from_route: '/', nav_type: 'push', ms: 1730, bucket: '1000_2000', timed_out: false },
  wechat_guide_view: { product_id: 'pack_s' },
  gallery_view: { page: 2 },
  catalogue_see_all: { category: 'food-drink' },
  gallery_work_view: { template_id: 'grilled-dish', category: 'food' },
  gallery_reuse: { template_id: 'grilled-dish', surface: 'work' },
  work_report: { reason: 'privacy' },
  contact_sales_click: { page: '/zh/pricing' },
  business_inquiry_submit: { volume: '500_2000', uses: ['ecommerce', 'social'] },
  checkout_start: { ...checkout, code: 'SPRING20', discount_percent: 20, in_wechat: true },
  purchase: { ...checkout, product_id: 'pack_s', tier: 'pack', interval: null, form: 'one_time', amount_usd: pack.priceUsd, credits: pack.credits, code: 'SPRING20', amount_discount_usd: pack.priceUsd / 5 },
  template_view: { template_id: 'ramen-studio', category: 'food', surface: 'workspace' },
  template_favorite: { template_id: 'ramen-studio', category: 'food-drink', action: 'add', surface: 'create_card' },
  template_toggle: { template_id: 'ramen-studio', key: 'replate', action: 'confirmed', surface: 'workspace' },
  paywall_select: { product_id: 'pro_yearly', method: 'cn_card' },
  checkout_cancel: { product_id: 'pack_m', method: 'alipay' },
  upload_error: { reason: 'transfer_failed' },
  unlock_click: { mark: 'sample' },
  unlock_paid: { credits: 90 },
  app_update_prompt: { action: 'shown', reason: 'version' },
  template_share: { template_id: 'ramen-studio', category: 'food-drink', method: 'native', share_id: 'k3x9m2pa' },
  template_share_open: { template_id: 'ramen-studio', share_id: 'k3x9m2pa', signed_in: false, referrer_host: 'mp.weixin.qq.com' },
  template_share_signup_start: { template_id: 'ramen-studio', share_id: null },
  template_share_generate: { template_id: 'ramen-studio', share_id: 'k3x9m2pa' },
  template_collection_open: { collection_id: 'a2p138a5lj0w', entries: 5, signed_in: false, referrer_host: 'mp.weixin.qq.com' },
  template_collection_signup_start: { collection_id: 'a2p138a5lj0w', template_id: 'ramen-studio' },
}

const EVENT_NAMES = [
      'app_update_prompt',
      'business_inquiry_submit',
      'catalogue_see_all',
      'checkout_cancel',
      'checkout_start',
      'code_redeem',
      'contact_sales_click',
      'experiment_exposure',
      'gallery_reuse',
      'gallery_view',
      'gallery_work_view',
      'generate',
      'generate_refused',
      'invite_reward',
      'invite_share',
      'nav_timing',
      'paywall_select',
      'paywall_view',
      'purchase',
      'signup',
      'template_collection_open',
      'template_collection_signup_start',
      'template_favorite',
      'template_share',
      'template_share_generate',
      'template_share_open',
      'template_share_signup_start',
      'template_toggle',
      'template_view',
      'unlock_click',
      'unlock_paid',
      'upload',
      'upload_error',
      'wechat_guide_view',
      'work_report',
    ]

describe('event dictionary (ARCHITECTURE §16.2)', () => {
  it('covers exactly the named events', () => {
    expect(Object.keys(eventSchemas).sort()).toEqual(EVENT_NAMES)
  })

  it('sends every event from exactly one side', () => {
    const sides = [...SERVER_EVENTS, ...BROWSER_EVENTS]
    expect(new Set(sides).size).toBe(sides.length)
    expect([...sides].sort()).toEqual(Object.keys(eventSchemas).sort())
    // §16.2 (T74): checkout_cancel is a server event; the other three are browser events.
    expect(SERVER_EVENTS).toContain('checkout_cancel')
    expect(BROWSER_EVENTS).toEqual(expect.arrayContaining(['template_view', 'paywall_select', 'upload_error']))
  })

  // T74: template_view's category is the same slug generate sends: the display name before T75,
  // the category key after it, which is already a slug and passes unchanged.
  it('sends template_view with the category slug, old names and T75 keys alike', () => {
    expect(validateEvent('template_view', { template_id: 'ramen-studio', category: 'Food & Drink', surface: 'workspace' }).ok).toBe(false)
    expect(categorySlug('Food & Drink')).toBe('food-drink')
    expect(categorySlug('food-drink')).toBe('food-drink')
    expect(validateEvent('template_view', { template_id: 'ramen-studio', category: categorySlug('Food & Drink'), surface: 'workspace' }).ok).toBe(true)
  })

  // T74: enums only, so no file name, message or free text fits.
  it('keeps the four T74 events to their enums', () => {
    expect(validateEvent('template_view', { ...(valid.template_view as object), surface: 'gallery' }).ok).toBe(false)
    expect(validateEvent('template_view', { template_id: 'ramen-studio', category: 'food' }).ok).toBe(false)
    expect(validateEvent('paywall_select', { product_id: 'pro_yearly', method: 'paypal' }).ok).toBe(false)
    expect(validateEvent('checkout_cancel', { product_id: 'unknown', method: 'card' }).ok).toBe(false)
    expect(validateEvent('upload_error', { reason: 'IMG_0042.HEIC is too large' }).ok).toBe(false)
    expect(validateEvent('upload_error', { reason: 'too_large', file: 'IMG_0042.HEIC' }).ok).toBe(false)
  })

  it.each(Object.entries(valid))('accepts a well-formed %s', (event, props) => {
    expect(validateEvent(event as EventName, props)).toMatchObject({ ok: true })
  })

  it('rejects unknown properties, wrong enums and missing fields', () => {
    expect(validateEvent('signup', { method: 'email', plan: 'pro' }).ok).toBe(false)
    expect(validateEvent('signup', { method: 'github' }).ok).toBe(false)
    // Phone sign-ups (T63) report as phone.
    expect(validateEvent('signup', { method: 'phone' }).ok).toBe(true)
    expect(validateEvent('generate', { ...generate, duration_ms: undefined }).ok).toBe(false)
    expect(validateEvent('generate', { ...generate, batch_size: 200 }).ok).toBe(true)
    expect(validateEvent('generate', { ...generate, batch_size: 201 }).ok).toBe(false)
    expect(validateEvent('paywall_view', { trigger: 'tier_required' }).ok).toBe(true)
    expect(validateEvent('purchase', checkout).ok).toBe(false)
    expect(validateEvent('contact_sales_click', { page: '/pricing' }).ok).toBe(true)
    expect(validateEvent('contact_sales_click', { page: '/account' }).ok).toBe(false)
  })

  // Template share links (Owner 2026-11-13): a host, never an address; slugs only on signup.
  it('keeps the share funnel to hosts and slugs', () => {
    expect(validateEvent('template_share_open', { ...(valid.template_share_open as object), referrer_host: 'https://mp.weixin.qq.com/s/abc' }).ok).toBe(false)
    expect(validateEvent('template_share_open', { ...(valid.template_share_open as object), referrer_host: 'www.google.com' }).ok).toBe(false)
    expect(validateEvent('template_share', { ...(valid.template_share as object), method: 'email' }).ok).toBe(false)
    expect(validateEvent('signup', { method: 'email', share_template_id: 'ramen-studio', share_id: 'k3x9m2pa' }).ok).toBe(true)
    expect(validateEvent('signup', { method: 'email', share_template_id: 'Ramen Studio' }).ok).toBe(false)
  })

  // Template collection links (§5.1g): the 12-character link id only, a host, never an address.
  it('keeps the collection funnel to link ids and hosts', () => {
    expect(validateEvent('template_collection_open', { ...(valid.template_collection_open as object), collection_id: 'short' }).ok).toBe(false)
    expect(validateEvent('template_collection_open', { ...(valid.template_collection_open as object), referrer_host: 'https://mp.weixin.qq.com/s/abc' }).ok).toBe(false)
    expect(validateEvent('template_collection_open', { ...(valid.template_collection_open as object), entries: 0 }).ok).toBe(false)
    expect(validateEvent('signup', { method: 'email', share_collection_id: 'a2p138a5lj0w' }).ok).toBe(true)
    expect(validateEvent('signup', { method: 'email', share_collection_id: 'A2P138A5LJ0W' }).ok).toBe(false)
  })

  // 中国银行卡 (T64, ARCHITECTURE §6.3): checkout_start.method = 'cn_card'.
  it('takes cn_card as a checkout method', () => {
    expect(validateEvent('checkout_start', { ...checkout, method: 'cn_card' }).ok).toBe(true)
    expect(validateEvent('purchase', { ...valid.purchase as object, method: 'cn_card' }).ok).toBe(true)
    expect(validateEvent('checkout_start', { ...checkout, method: 'wechat' }).ok).toBe(false)
  })
})

describe('app_update_prompt (T90)', () => {
  // T90: the new-version banner, enums only.
  it('keeps app_update_prompt to its enums', () => {
    expect(BROWSER_EVENTS).toContain('app_update_prompt')
    expect(validateEvent('app_update_prompt', { action: 'refreshed', reason: 'error' }).ok).toBe(true)
    expect(validateEvent('app_update_prompt', { action: 'clicked', reason: 'version' }).ok).toBe(false)
    expect(validateEvent('app_update_prompt', { action: 'shown', reason: 'version', version: 'dpl_1' }).ok).toBe(false)
  })
})

describe('nav_timing (cn-nav-speed plan G)', () => {
  it('takes route patterns only, never a raw path with an id or a query', () => {
    const base = { from_route: '/', nav_type: 'push', ms: 400, bucket: '300_600', timed_out: false }
    for (const route of ['/', '/pricing', '/s/t/[id]', '/blog/how-to-photograph-food', '/partners/apply']) {
      expect(validateEvent('nav_timing', { ...base, route }).ok).toBe(true)
    }
    for (const route of ['/s/t/abcdef123456', '/zh/pricing?x=1', 'pricing', '/s/w/3f2a9b', '/a_b', '/A']) {
      expect(validateEvent('nav_timing', { ...base, route }).ok).toBe(false)
    }
    expect(validateEvent('nav_timing', { ...base, route: '/', ms: 15_001 }).ok).toBe(false)
  })
})

describe('no personal data in events (ARCHITECTURE §16.1)', () => {
  it.each([
    ['an email field', { method: 'email', email: 'a@b.co' }],
    ['user copy', { ...generate, copy: 'tonkotsu ramen' }],
    ['the optional note', { ...generate, note: 'make it brighter' }],
    ['an edit instruction', { ...generate, edit_scope: 'background', instruction: 'Put it on a beach' }],
    ['a prompt', { ...generate, prompt: 'WRAPPED studio shot' }],
    ['an image URL', { ...generate, image_url: 'https://r2.example/outputs/u/j.png' }],
  ])('refuses %s, naming the key but never echoing the value', (_, props) => {
    const result = validateEvent('generate', props)
    expect(result.ok).toBe(false)
    expect(JSON.stringify(result)).not.toMatch(/a@b\.co|ramen|brighter|WRAPPED|r2\.example/)
  })

  it('refuses an email or URL smuggled into an id-shaped property', () => {
    expect(validateEvent('generate', { ...generate, template_id: 'someone@example.com' }).ok).toBe(false)
    expect(validateEvent('generate', { ...generate, category: 'https://evil.example' }).ok).toBe(false)
    expect(validateEvent('checkout_start', { ...checkout, product_id: 'Starter Monthly for a@b.co' }).ok).toBe(false)
    expect(validateEvent('generate', { ...generate, error_code: 'failed for a@b.co' }).ok).toBe(false)
  })
})

// T86 (DESIGN §6.9 item 8): the volume band and uses, and nothing a person typed.
describe('business_inquiry_submit', () => {
  it('takes known choices only and refuses contact details', () => {
    expect(validateEvent('business_inquiry_submit', { volume: 'over_10000', uses: ['ads'] }).ok).toBe(true)
    expect(validateEvent('business_inquiry_submit', { volume: 'over_10000', uses: [] }).ok).toBe(false)
    expect(validateEvent('business_inquiry_submit', { volume: 'lots', uses: ['ads'] }).ok).toBe(false)
    expect(validateEvent('business_inquiry_submit', { volume: 'over_10000', uses: ['ads'], email: 'a@b.co' }).ok).toBe(false)
    expect(validateEvent('business_inquiry_submit', { volume: 'over_10000', uses: ['ads'], company: 'Acme' }).ok).toBe(false)
  })
})

describe('uploadSizeBucket', () => {
  it('buckets by MiB', () => {
    expect(uploadSizeBucket(900_000)).toBe('<1MB')
    expect(uploadSizeBucket(1024 * 1024)).toBe('1-5MB')
    expect(uploadSizeBucket(5 * 1024 * 1024)).toBe('1-5MB')
    expect(uploadSizeBucket(18_000_000)).toBe('>5MB')
  })
})

// T73: with WeChat Pay on, the Stripe wallet line starts as alipay_or_wechat; purchase names the
// wallet that paid.
describe('wallet methods (T73)', () => {
  it('starts the wallet line as alipay_or_wechat and buys with alipay or wechat_pay', () => {
    expect(validateEvent('checkout_start', { ...checkout, method: 'alipay_or_wechat' }).ok).toBe(true)
    expect(validateEvent('checkout_start', { ...checkout, method: 'alipay' }).ok).toBe(true)
    expect(validateEvent('checkout_start', { ...checkout, method: 'wechat_pay' }).ok).toBe(false)
    expect(validateEvent('purchase', { ...valid.purchase as object, method: 'wechat_pay' }).ok).toBe(true)
    expect(validateEvent('purchase', { ...valid.purchase as object, method: 'alipay_or_wechat' }).ok).toBe(false)
  })
})

describe('generate_refused (ARCHITECTURE §5.1a, T81)', () => {
  it('carries which entry refused, never the words', () => {
    expect(SERVER_EVENTS).toContain('generate_refused')
    expect(validateEvent('generate_refused', { reason: 'identity_swap', source: 'workspace', note: 'x' }).ok).toBe(false)
    expect(validateEvent('generate_refused', { reason: 'nsfw', source: 'workspace' }).ok).toBe(false)
    expect(validateEvent('generate_refused', { reason: 'identity_swap', source: 'web' }).ok).toBe(false)
  })

  it('gallery events carry no work id and no free text (T108)', () => {
    expect(validateEvent('gallery_work_view', { template_id: 'a', category: 'food', job_id: 'x' }).ok).toBe(false)
    expect(validateEvent('gallery_view', { page: 21 }).ok).toBe(false)
    expect(validateEvent('work_report', { reason: 'other', note: 'hi' }).ok).toBe(false)
  })
})

// A poster with an organiser logo and four featured prize photos fills five slots (shotviva#678).
describe('generate slots_filled', () => {
  it('takes as many keys as a template can have slots', () => {
    const slots = eventSchemas.generate.shape.slots_filled
    expect(slots.safeParse(['logo', 'prize_a', 'prize_b', 'prize_c', 'prize_d']).success).toBe(true)
    expect(slots.safeParse(Array.from({ length: 9 }, (_, i) => `s${i}`)).success).toBe(false)
  })
})
