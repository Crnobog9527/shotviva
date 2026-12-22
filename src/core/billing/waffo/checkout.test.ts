import { verify } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

import type { ProductId } from '../../config'
import { PRODUCT_IDS } from '../../config'
import { TEST_PRODUCTS } from '../stripe/test-products'
import { WAFFO_SESSION_TTL_SECONDS, createWaffoCheckout, type WaffoCheckoutDeps } from './checkout'
import { signWaffoRequest, type WaffoSessionRequest } from './client'
import { normalizePem } from './config'
import { waffoKeys } from '../../../../tests/fakes/waffo'
import { MEMBERSHIP_PRODUCT_IDS, type MembershipProductId } from '../../waffo-env'

const USER = '00000000-0000-4000-8000-000000000001'
const PRODUCT_IDS_MAP = Object.fromEntries(PRODUCT_IDS.map((id) => [id, `PROD_${id.replace('_', '')}`])) as Record<ProductId, string>
const SUBSCRIPTION_IDS = Object.fromEntries(MEMBERSHIP_PRODUCT_IDS.map((id) => [id, `PROD_sub${id.replace('_', '')}`])) as Record<MembershipProductId, string>
const SESSION = {
  sessionId: 'cs_550e8400-e29b-41d4-a716-446655440000',
  checkoutUrl: 'https://checkout.waffo.ai/shotviva/checkout/cs_550e8400-e29b-41d4-a716-446655440000',
  expiresAt: '2026-11-06T12:00:00.000Z',
}

function harness(session: unknown = SESSION) {
  const create = vi.fn<(request: WaffoSessionRequest) => Promise<unknown>>(async () => session)
  const trackStart = vi.fn()
  const deps: WaffoCheckoutDeps = {
    waffo: { createCheckoutSession: create },
    products: TEST_PRODUCTS,
    productIds: PRODUCT_IDS_MAP,
    subscriptionProductIds: SUBSCRIPTION_IDS,
    origin: 'https://shotviva-git-validation-preview.vercel.app',
    returnToHosts: ['graylum.ai'],
    trackStart,
    newOrderRef: () => 'order-ref-1',
  }
  return { deps, create, trackStart }
}

const body = (productId: ProductId, method: 'card' | 'alipay' = 'card') => ({ product_id: productId, method, locale: 'en' as const })

describe('createWaffoCheckout without an email (T63)', () => {
  it('carries no buyer email: Waffo’s checkout page collects it (T63: phone accounts may have none)', async () => {
    const { deps, create } = harness()
    await createWaffoCheckout(deps, { userId: USER, body: body('pro_yearly', 'alipay') })
    expect(JSON.stringify(create.mock.calls[0])).not.toMatch(/email/i)
  })
})

describe('methods on the Waffo page match the paywall rows', () => {
  // Owner 2026-11-21: methods come from the session's allow-list, never the dashboard. Card row =
  // cards; wallet row = Alipay, plus WeChat Pay when WAFFO_WECHAT_PAY is on and the price is under
  // its $420 cap. Card row = cards, Apple Pay and Google Pay for a subscription and a pack
  // (Owner 2026-11-25; Waffo test mode accepts that list on a USD subscription and refuses Alipay
  // there). Waffo takes include or exclude, never both.
  it('the wallet row offers Alipay and WeChat Pay only while the flag is on and the price is under the cap', async () => {
    const { deps, create } = harness()
    const on = { ...deps, wechatPay: true }
    await createWaffoCheckout(on, { userId: USER, body: body('max_yearly', 'alipay') })
    await createWaffoCheckout(on, { userId: USER, body: body('max_monthly', 'alipay') })
    await createWaffoCheckout(on, { userId: USER, body: body('pack_l', 'alipay') })
    await createWaffoCheckout(deps, { userId: USER, body: body('max_monthly', 'alipay') })
    await createWaffoCheckout(on, { userId: USER, body: body('starter_yearly', 'alipay') })
    const [over, under, pack, off, yearly] = create.mock.calls.map((call) => call[0] as unknown as Record<string, unknown>)
    expect(over).toMatchObject({ includePaymentMethods: ['alipay'] })
    expect(under).toMatchObject({ includePaymentMethods: ['alipay', 'wechat'] })
    expect(pack).toMatchObject({ includePaymentMethods: ['alipay', 'wechat'] })
    expect(off).toMatchObject({ includePaymentMethods: ['alipay'] })
    // Over the old CN¥1,000 cap, under today's $420.
    expect(yearly).toMatchObject({ includePaymentMethods: ['alipay', 'wechat'] })
  })

  it('the card row: a subscription and a pack both offer cards, Apple Pay and Google Pay', async () => {
    const { deps, create } = harness()
    const on = { ...deps, wechatPay: true }
    await createWaffoCheckout(on, { userId: USER, body: body('max_yearly') })
    await createWaffoCheckout(on, { userId: USER, body: body('pack_m') })
    await createWaffoCheckout(deps, { userId: USER, body: body('pack_m') })
    const [sub, pack, packOff] = create.mock.calls.map((call) => call[0] as unknown as Record<string, unknown>)
    expect(sub).toMatchObject({ productId: 'PROD_submaxyearly' })
    for (const request of [sub, pack, packOff]) expect(request).toMatchObject({ includePaymentMethods: ['card', 'applepay', 'googlepay'] })
  })

  it('never sends a blacklist beside the allow-list', async () => {
    const { deps, create } = harness()
    const on = { ...deps, wechatPay: true }
    for (const method of ['card', 'alipay'] as const) {
      for (const id of ['max_yearly', 'max_monthly', 'pack_s'] as const) await createWaffoCheckout(on, { userId: USER, body: body(id, method) })
    }
    for (const [request] of create.mock.calls) expect(request).not.toHaveProperty('excludePaymentMethods')
  })
})

describe('createWaffoCheckout', () => {
  it('a membership by card is the Waffo subscription product, cards and card wallets, priced from site.config (T50)', async () => {
    const { deps, create, trackStart } = harness()
    const result = await createWaffoCheckout(deps, { userId: USER, body: body('starter_monthly') })

    expect(result).toEqual({ url: SESSION.checkoutUrl })
    expect(create).toHaveBeenCalledWith({
      productId: 'PROD_substartermonthly',
      currency: 'USD',
      priceSnapshot: { amount: '19.90', taxIncluded: false, taxCategory: 'saas' },
      successUrl: 'https://shotviva-git-validation-preview.vercel.app/checkout?channel=waffo&p=starter_monthly',
      expiresInSeconds: WAFFO_SESSION_TTL_SECONDS,
      metadata: { user_id: USER, product_id: 'starter_monthly', method: 'card', locale: 'en' },
      orderMerchantExternalId: 'order-ref-1',
      language: 'en',
      includePaymentMethods: ['card', 'applepay', 'googlepay'],
    })
    expect(trackStart).toHaveBeenCalledWith(USER, {
      product_id: 'starter_monthly',
      tier: 'starter',
      interval: 'month',
      form: 'subscription',
      channel: 'waffo',
      method: 'card',
      in_wechat: false,
    }, 'en', expect.any(String))
  })

  it('Alipay and packs stay one-time products: no trial', async () => {
    const { deps, create, trackStart } = harness()
    await createWaffoCheckout(deps, { userId: USER, body: { ...body('max_yearly', 'alipay'), locale: 'zh' } })
    await createWaffoCheckout(deps, { userId: USER, body: body('pack_l') })
    const [alipay, pack] = create.mock.calls.map((call) => call[0] as unknown as Record<string, unknown>)
    for (const request of [alipay, pack]) {
      expect(request).not.toHaveProperty('withTrial')
    }
    expect(alipay).toMatchObject({ productId: 'PROD_maxyearly', priceSnapshot: { amount: '713.00' }, language: 'zh-Hans' })
    expect(pack).toMatchObject({ productId: 'PROD_packl' })
    expect(trackStart.mock.calls.map((call) => (call[1] as { form: string }).form)).toEqual(['one_time', 'one_time'])
  })

  it('keeps an allowlisted Graylum return in the success URL, drops anything else', async () => {
    const { deps, create } = harness()
    await createWaffoCheckout(deps, { userId: USER, body: { ...body('pack_s'), return_to: 'https://graylum.ai/app' } })
    await createWaffoCheckout(deps, { userId: USER, body: { ...body('pack_s'), return_to: 'https://evil.example/app' } })
    expect(create.mock.calls[0]?.[0].successUrl).toContain('from=graylum&return_to=https%3A%2F%2Fgraylum.ai%2Fapp')
    expect(create.mock.calls[1]?.[0].successUrl).toBe('https://shotviva-git-validation-preview.vercel.app/checkout?channel=waffo&p=pack_s')
  })

  it('refuses a session URL that is not on a Waffo host', async () => {
    const { deps, trackStart } = harness({ ...SESSION, checkoutUrl: 'https://checkout.evil.example/cs_1' })
    await expect(createWaffoCheckout(deps, { userId: USER, body: body('pack_s') })).rejects.toMatchObject({ code: 'INTERNAL' })
    expect(trackStart).not.toHaveBeenCalled()
  })

  it('refuses an unknown or unpriced product before calling Waffo', async () => {
    const { deps, create } = harness()
    deps.products = TEST_PRODUCTS.map((p) => (p.id === 'pack_m' ? { ...p, priceUsd: 0 } : p))
    await expect(createWaffoCheckout(deps, { userId: USER, body: body('pack_m') })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(create).not.toHaveBeenCalled()
  })
})

describe('signWaffoRequest', () => {
  it('signs METHOD\\nPATH\\nTIMESTAMP\\nbase64(sha256(body)) so Waffo’s public key verifies it', async () => {
    const { publicKey, privateKey } = waffoKeys()
    const input = { path: '/v1/actions/checkout/create-session', timestamp: '1705312200', body: '{"a":1}' }
    const signature = signWaffoRequest({ ...input, privateKey })
    // sha256 of '{"a":1}', base64.
    const digest = (await import('node:crypto')).createHash('sha256').update(input.body).digest('base64')
    const canonical = `POST\n${input.path}\n${input.timestamp}\n${digest}`
    expect(verify('sha256', Buffer.from(canonical), publicKey, Buffer.from(signature, 'base64'))).toBe(true)
  })
})

describe('normalizePem', () => {
  it('rewraps a one-line dashboard paste and keeps the PKCS#1 label', () => {
    const { privateKey } = waffoKeys()
    const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString()
    const oneLine = pem.trim().replaceAll('\n', '\\n')
    expect(normalizePem(oneLine, 'PRIVATE')).toBe(pem)
    const bare = pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '')
    expect(normalizePem(bare, 'PRIVATE')).toMatch(/^-----BEGIN PRIVATE KEY-----\n/)
  })
})

it('passes the same member price and signed-service metadata to the hosted session', async () => {
  const { deps, create } = harness()
  await createWaffoCheckout(deps, { userId: USER, body: body('pack_l'), quote: { credits: 4990, cents: 4242, memberTier: 'max' } })
  expect(create.mock.calls[0]?.[0]).toMatchObject({ priceSnapshot: { amount: '42.42', taxIncluded: false }, allowPromotionCodes: false,
    metadata: { product_id: 'pack_l', pricing_version: 'v2', quoted_usd_cents: '4242', pack_member_tier: 'max' } })
})

it('turns off subscription trials explicitly on every new v2 contract', async () => {
  const { deps, create } = harness()
  await createWaffoCheckout(deps, { userId: USER, body: body('starter_monthly'), quote: { credits: 1990, cents: 1990, memberTier: null } })
  expect(create.mock.calls[0]?.[0]).toMatchObject({ withTrial: false, includePaymentMethods: ['card', 'applepay', 'googlepay'], orderMerchantExternalId: 'v2_order-ref-1' })
})

describe('createWaffoCheckout inside WeChat’s browser', () => {
  // 「发起支付未完成」 shows whether the buyer was inside WeChat; the flag rides on the saved metadata.
  it('marks a checkout opened in WeChat’s browser, and adds nothing otherwise', async () => {
    const { deps, create } = harness()
    await createWaffoCheckout(deps, { userId: USER, body: body('pro_monthly', 'alipay'), inWechat: true })
    await createWaffoCheckout(deps, { userId: USER, body: body('pro_monthly', 'alipay') })
    expect(create.mock.calls[0]?.[0].metadata).toMatchObject({ in_wechat: 'true' })
    expect(create.mock.calls[1]?.[0].metadata).not.toHaveProperty('in_wechat')
  })

  it('checkout_start says whether the buyer was inside WeChat’s browser', async () => {
    const { deps, trackStart } = harness()
    await createWaffoCheckout(deps, { userId: USER, body: body('pro_monthly', 'alipay'), inWechat: true })
    expect(trackStart).toHaveBeenCalledWith(USER, expect.objectContaining({ method: 'alipay', in_wechat: true }), 'en', expect.any(String))
  })

  it('WeChat Pay alone on the wallet row, only while Waffo offers it for the price', async () => {
    const { deps, create } = harness()
    const on = { ...deps, wechatPay: true }
    const only = { ...body('pro_monthly', 'alipay'), wallet: 'wechat_pay' as const }
    await createWaffoCheckout(on, { userId: USER, body: only })
    await createWaffoCheckout(on, { userId: USER, body: { ...only, product_id: 'max_yearly' } })
    await createWaffoCheckout(deps, { userId: USER, body: only })
    const [under, over, off] = create.mock.calls.map((call) => call[0] as unknown as Record<string, unknown>)
    expect(under).toMatchObject({ includePaymentMethods: ['wechat'] })
    expect(over).toMatchObject({ includePaymentMethods: ['alipay'] })
    expect(off).toMatchObject({ includePaymentMethods: ['alipay'] })
  })
})
