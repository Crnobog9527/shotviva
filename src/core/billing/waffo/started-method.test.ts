import { describe, expect, it, vi } from 'vitest'

import type { ProductId } from '../../config'
import { PRODUCT_IDS } from '../../config'
import { MEMBERSHIP_PRODUCT_IDS, type MembershipProductId } from '../../waffo-env'
import type { Attempt } from '../catalog-attempt'
import { TEST_PRODUCTS } from '../stripe/test-products'
import { createWaffoCheckout, startedMethod, type WaffoCheckoutDeps } from './checkout'

vi.mock('server-only', () => ({}))

// 「发起支付未完成」 shows the method the Waffo page offered. With a WeChat-Pay-only wallet row
// (body.wallet, sent by pages loaded before the WeChat browser guide) the body still says 'alipay',
// so the saved attempt records 'wechat_pay' (列表: 微信支付), not 支付宝.

const USER = '00000000-0000-4000-8000-000000000001'
const SESSION = { sessionId: 'cs_1', checkoutUrl: 'https://checkout.waffo.ai/s/cs_1', expiresAt: '2026-11-23T00:30:00Z' }

describe('startedMethod', () => {
  it('a wallet row narrowed to WeChat alone is WeChat Pay; anything else keeps the picked method', () => {
    expect(startedMethod('alipay', ['wechat'])).toBe('wechat_pay')
    expect(startedMethod('alipay', ['alipay', 'wechat'])).toBe('alipay')
    expect(startedMethod('alipay', ['alipay'])).toBe('alipay')
    expect(startedMethod('card', ['card', 'applepay', 'googlepay'])).toBe('card')
    expect(startedMethod('alipay')).toBe('alipay')
  })
})

describe('createWaffoCheckout (bound) saves the offered method', () => {
  async function lockedMethod(wechatPay: boolean, wallet?: 'wechat_pay', productId: ProductId = 'pro_monthly') {
    const calls: { fn: string; args: Record<string, unknown> }[] = []
    const db = {
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args })
        if (fn === 'catalog_channel_price') return { data: null, error: null }
        if (fn === 'lock_catalog_checkout') return { data: { params: args.p_params, session_id: null, session_url: null }, error: null }
        if (fn === 'claim_waffo_catalog_session') return { data: { claimed: true }, error: null }
        if (fn === 'attach_catalog_session') return { data: true, error: null }
        throw new Error('unexpected ' + fn)
      }),
    }
    const deps: WaffoCheckoutDeps = {
      waffo: { createCheckoutSession: vi.fn(async () => SESSION) },
      products: TEST_PRODUCTS,
      productIds: Object.fromEntries(PRODUCT_IDS.map((id) => [id, `PROD_${id}`])) as Record<ProductId, string>,
      subscriptionProductIds: Object.fromEntries(MEMBERSHIP_PRODUCT_IDS.map((id) => [id, `PROD_sub_${id}`])) as Record<MembershipProductId, string>,
      origin: 'https://shotviva-git-validation-preview.vercel.app',
      returnToHosts: [],
      trackStart: vi.fn(),
      newOrderRef: () => 'order-ref-1',
      wechatPay,
    }
    const body = { product_id: productId, method: 'alipay' as const, locale: 'zh' as const, ...(wallet && { wallet }) }
    const attempt = { token: '11111111-2222-5333-8444-555555555555', hash: 'h', revision: 2, body, quote: { price: { cents: 100 } } } as unknown as Attempt
    await createWaffoCheckout(deps, { userId: USER, body, bound: { attempt, db: db as never, store: { storeId: 's', mode: 'test' } } })
    return calls.find((c) => c.fn === 'lock_catalog_checkout')!.args.p_method
  }

  it('wallet=wechat_pay is saved as wechat_pay', async () => {
    expect(await lockedMethod(true, 'wechat_pay')).toBe('wechat_pay')
  })

  it('stays alipay when WeChat Pay is off or over its cap, and for the plain wallet row', async () => {
    expect(await lockedMethod(false, 'wechat_pay')).toBe('alipay')
    expect(await lockedMethod(true, 'wechat_pay', 'max_yearly')).toBe('alipay')
    expect(await lockedMethod(true)).toBe('alipay')
  })
})
