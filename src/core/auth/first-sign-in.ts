import 'server-only'
import { cookies, headers } from 'next/headers'

import { bindSignupReferral } from '../affiliate/referral'
import { noteSignupGift } from '../alerts'
import { track } from '../analytics'
import { A7S_SIGNUP_COOKIE } from '../analytics/a7s/config'
import { COLLECTION_COOKIE, parseCollectionMark } from '../analytics/collection-link'
import { parseShareMark, SHARE_COOKIE } from '../analytics/share-link'
import { FIRST_TOUCH_COOKIE, recordFirstTouchAtSignIn } from '../attribution/sign-in'
import { serverEnv } from '../env'
import { signupExperiments, syncExperimentsAtSignIn } from '../experiments/server'
import type { Locale } from '../i18n/locales'
import { billingGrant, grantSignupCredits } from './free-credits'
import { consumeSignupCode, prepareSignupCode, type SignupBenefits } from './signup-code'
import { claimQuietly } from './signup-gift-claim'
import { recordSignupGeo, signupGeoOf } from './signup-geo'
import { clientIp, recordSignupIp } from './signup-ip'
import { staffSignup, type StaffOrigin } from './staff-signup'
import { createAdminSupabase } from './supabase-admin'

export type SignInMethod = 'email' | 'google' | 'phone'

// Runs after any verified sign-in (email link, Google, password). Order matters: the IP is
// stored before the grant so the same-IP rule in grant_credits (0184) can see it.
// `signup` (ARCHITECTURE §16.2) fires once per account. With an IP (always, behind Vercel) the
// first sign-in is the one that stored it: the grant can no longer tell, since an account the
// same-IP rule refuses never has a grant applied. Without one (local dev) it falls back to the
// grant, whose signup idempotency key applies only once.
// `locale` is the language the account signed up in (user_metadata) or else the page's.
// A template share link and a template collection link opened before signing up
// (core/analytics/share-link.ts, collection-link.ts), and the A/B variants this browser saw first
// (ARCHITECTURE §16.5).
type Jar = { get(name: string): { value: string } | undefined }
export function signupMarks(jar: Jar, experiments: Parameters<typeof signupExperiments>[0]) {
  const share = parseShareMark(jar.get(SHARE_COOKIE)?.value)
  const collection = parseCollectionMark(jar.get(COLLECTION_COOKIE)?.value)
  const seen = signupExperiments(experiments)
  return {
    ...(share ? { share_template_id: share.templateId, share_id: share.shareId } : {}),
    ...(collection ? { share_collection_id: collection } : {}),
    ...(seen ? { experiments: seen } : {}),
  }
}

// Local dev runs on http; everywhere else the cookie is Secure.
const isSecure = (head: Headers) => head.get('x-forwarded-proto') !== 'http'

// Only a first sign-in (a new account) binds a partner's link: this browser's cookie, else the one
// stored at email sign-up when the link is verified on another device (2021, core/affiliate/referral).
async function bindFirstReferral(userId: string, first: boolean, fresh: boolean, cookie: string | undefined, signupConfirmation: boolean) {
  if (first) await bindSignupReferral(userId, fresh, cookie, signupConfirmation)
}

// The signup gift (0 for a staff sign-up). 1480: an account over the per-network allowance is
// pending; a confirmed phone or a linked Google account pays it now (a phone or Google sign-up,
// or a Google account just linked). 2026: one the daily cap left pending is paid by the grant at
// a later sign-in on a day with room (or by the daily catch-up, /api/cron/signup-gift-catch-up).
async function payGift(admin: ReturnType<typeof createAdminSupabase>, userId: string, gift: number) {
  const granted = await grantSignupCredits(billingGrant(admin), userId, gift)
  const claimed = !granted && gift > 0 && (await claimQuietly(admin, userId))
  return { granted, claimed }
}

// A partner's link (sv_ref) binds before the signup code is redeemed: an org member's invite code
// binds the customer to the org only when nobody else already has (§6.5). A staff sign-up skips
// both; the code cookie is still cleared. With an IP (always, behind Vercel) the first sign-in is
// known before the gift (`knownFirst`), and the link binds first: grant_credits gives an org
// partner's sign-up the looser per-network allowance from that binding, and pays the org bonus
// after the gift (2024). Without one (local dev) the first sign-in is only known from the grant,
// so the link binds after it, as before. Answers whether this is the account's first sign-in.
async function bindAndPayGift(
  admin: ReturnType<typeof createAdminSupabase>,
  userId: string,
  o: { knownFirst: boolean | null; staff: boolean | 'unchecked'; gift: number; cookie: string | undefined; signupConfirmation: boolean },
): Promise<boolean> {
  if (o.knownFirst !== null) await bindFirstReferral(userId, o.knownFirst, o.knownFirst && !o.staff, o.cookie, o.signupConfirmation)
  const { granted, claimed } = await payGift(admin, userId, o.staff ? 0 : o.gift)
  const first = o.knownFirst ?? granted
  // A gift paid at a later sign-in (a claim, or a daily-cap catch-up) still counts toward today's.
  if ((granted || claimed) && !first) noteSignupGift()
  if (o.knownFirst === null) await bindFirstReferral(userId, first, first && !o.staff, o.cookie, o.signupConfirmation)
  return first
}

// An unchecked staff link (the org lookup failed) leaves the IP for the next sign-in to store, so
// that one is still the account's first for mark_staff_signup (1950).
// With the IP goes the sign-up place, once (account_signup_geo, 2073).
async function recordIpUnlessUnchecked(admin: ReturnType<typeof createAdminSupabase>, userId: string, head: Headers, staff: boolean | 'unchecked') {
  const stored = staff !== 'unchecked' && (await recordSignupIp(admin, userId, clientIp(head)))
  if (stored) await recordSignupGeo(admin, userId, signupGeoOf(head))
  return stored
}

// A7s takes the sign-up from the page (core/analytics/browser/a7s.ts consumeSignupMark): a
// short-lived mark holding the method and the collection link it came from (if any), read once by
// the next page that loads.
async function markSignupForA7s(jar: Awaited<ReturnType<typeof cookies>>, method: SignInMethod): Promise<void> {
  try {
    const collection = parseCollectionMark(jar.get(COLLECTION_COOKIE)?.value)
    jar.set(A7S_SIGNUP_COOKIE, collection ? `${method}.${collection}` : method, { path: '/', maxAge: 10 * 60, sameSite: 'lax', secure: isSecure(await headers()) })
  } catch {
    // Analytics never fails a sign-in.
  }
}

export async function onVerifiedSignIn(
  userId: string,
  benefits: SignupBenefits,
  method: SignInMethod,
  locale: Locale,
  // The staff link this sign-up came from (core/auth/staff-signup staffOriginFor), if any.
  staffOrigin?: StaffOrigin | null,
  // The sign-in is the click on a signup confirmation link: only then may the partner stored at
  // email sign-up bind (2021). Any other first verification (a password reset or magic link on an
  // unconfirmed account, Google) only clears it.
  signupConfirmation?: boolean,
): Promise<void> {
  const admin = createAdminSupabase()
  const head = await headers()
  const address = clientIp(head)
  // An org's staff link (next = /join/org/<token>, or the origin stored at sign-up) on a new account signs up a staff account: no
  // free credits, now or later (the stored refusal 'staff' stops every retry and claim,
  // 1940/1950), and no signup code or partner binding. Before the signup IP is stored (the SQL
  // reads "no IP yet" as the first verified sign-in) and before the grant, so it refuses.
  const staff = await staffSignup(admin, userId, staffOrigin ?? null)
  const ipStored = await recordIpUnlessUnchecked(admin, userId, head, staff)
  const jar = await cookies()
  const useStored = signupConfirmation === true
  // 2031: a new customer's sign-up code is staged before the gift, so an org staff invite code
  // gets the org channel's gift allowance. Known only with an IP (always behind Vercel).
  const prepared = address && ipStored && !staff ? await prepareSignupCode(admin, userId, useStored) : undefined
  const first = await bindAndPayGift(admin, userId, {
    knownFirst: address ? ipStored : null, staff, gift: benefits.freeCredits,
    cookie: jar.get('sv_ref')?.value, signupConfirmation: useStored,
  })
  const fresh = first && !staff
  const kind = await consumeSignupCode(admin, userId, { first, fresh, useStored, prepared }, benefits.invite, locale)
  // A/B variants onto the account, and the account's back into the cookie (ARCHITECTURE §16.5).
  const experiments = await syncExperimentsAtSignIn(admin, userId, first, jar, isSecure(head))
  // Where this browser first landed, onto the account once (ARCHITECTURE §16.6).
  await recordFirstTouchAtSignIn(admin, userId, jar.get(FIRST_TOUCH_COOKIE)?.value, serverEnv().SUPABASE_SERVICE_ROLE_KEY)
  if (first) {
    // 1350: tell the Owner when half, then all, of today's signup gifts are gone (after()).
    noteSignupGift()
    track('signup', { method, code_kind: kind, ...signupMarks(jar, experiments) }, { distinctId: userId, locale })
    await markSignupForA7s(jar, method)
  }
}
