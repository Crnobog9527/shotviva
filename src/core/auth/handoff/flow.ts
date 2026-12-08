import 'server-only'
import type { SignupBenefits } from '../signup-code'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { currentLocale } from '../../i18n/server'
import { onVerifiedSignIn } from '../first-sign-in'
import { requestSignInCode, verifyError } from '../flows/phone'
import { failed, type FormState } from '../flows/form-state'
import { formFields } from '../flows/schemas'
import { maskPhone, parseStoredPhone, type MainlandPhone } from '../phone/phone-number'
import { metadataLocale } from '../session-user'
import { staffOriginFor } from '../staff-signup'
import { createAdminSupabase } from '../supabase-admin'
import { createSessionSupabase } from '../supabase-server'
import { handoffNext } from './link'
import { consumeHandoff, peekHandoff, type HandoffAccount } from './store'
import { handoffHash } from './token'

// The other browser's half of the WeChat sign-in hand-off (ARCHITECTURE §7「微信交接登录」): the
// reference names an account; the visitor proves it is theirs with an SMS code to that account's
// number, through the same limits, hCaptcha and Supabase phone sign-in as /login. The number itself
// never reaches this browser, only its masked form. The reference is spent by the first code that
// checks out, and only for the account it names.

export type HandoffView = { status: 'ok'; phone: string; consented: boolean } | { status: 'expired' }

type Live = { hash: string; account: HandoffAccount; phone: MainlandPhone }

async function live(token: unknown): Promise<Live | null> {
  const hash = handoffHash(token)
  const account = hash ? await peekHandoff(createAdminSupabase(), hash) : null
  const phone = parseStoredPhone(account?.phone)
  return hash && account && phone ? { hash, account, phone } : null
}

export async function readHandoff(token: unknown): Promise<HandoffView> {
  const found = await live(token)
  if (!found) return { status: 'expired' }
  return { status: 'ok', phone: maskPhone(found.phone.digits), consented: found.account.consented }
}

const tokenField = z.string().max(80)
const sendSchema = z.object({ token: tokenField, consent: z.string().max(8).optional(), captchaToken: z.string().max(4096).optional() })
const verifySchema = z.object({ token: tokenField, code: z.string().regex(/^\d{6}$/), next: z.string().max(512).optional() })

export async function sendHandoffCode(form: FormData): Promise<FormState> {
  const parsed = sendSchema.safeParse(formFields(form))
  const found = parsed.success ? await live(parsed.data.token) : null
  if (!parsed.success || !found) return failed('AUTH_HANDOFF_EXPIRED')
  // Owner 2026-12-08: an account that recorded the phone-number consent at sign-up sees one line
  // instead of the box; any other still ticks it, checked here as on /login.
  if (!found.account.consented && parsed.data.consent !== 'on') return failed('AUTH_CONSENT_REQUIRED')
  return requestSignInCode(found.phone, { captchaToken: parsed.data.captchaToken, create: false })
}

export async function verifyHandoffCode(form: FormData, options: SignupBenefits): Promise<FormState> {
  const fields = formFields(form)
  const parsed = verifySchema.safeParse(fields)
  if (!parsed.success) return failed(tokenField.safeParse(fields.token).success ? 'AUTH_OTP_INVALID' : 'AUTH_HANDOFF_EXPIRED')
  const found = await live(parsed.data.token)
  if (!found) return failed('AUTH_HANDOFF_EXPIRED')

  const supabase = await createSessionSupabase()
  const { data, error } = await supabase.auth.verifyOtp({ phone: found.phone.e164, token: parsed.data.code, type: 'sms' })
  if (error || !data.user) return failed(verifyError(error))
  // Spent only now, so a mistyped code leaves the link usable; and only for the account the code
  // signed in: the number may belong to another account by now. Otherwise that session goes again.
  if (!(await consumeHandoff(createAdminSupabase(), found.hash, data.user.id))) {
    await supabase.auth.signOut({ scope: 'local' })
    return failed('AUTH_HANDOFF_EXPIRED')
  }
  const locale = await currentLocale()
  await onVerifiedSignIn(data.user.id, options, 'phone', metadataLocale(data.user) ?? locale, staffOriginFor(null, data.user))
  redirect(handoffNext(parsed.data.next, locale))
}
