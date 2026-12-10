import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { ClientMessages, currentLocale } from '@/core/i18n/server'
import { CONNECT_PAGE_PATH } from '@/core/partner'

import {
  googleAction,
  handoffReadAction,
  handoffSendAction,
  handoffVerifyAction,
  loginAction,
  phoneSendAction,
  phoneVerifyAction,
  resendSignupAction,
} from '@/app/auth/actions'

import { LoginScreen } from '../auth-screens'
import { sender } from '../sender'
import { ROUTE_MESSAGES } from '../../client-message-keys'

// Mainland phone sign-in is offered on the Chinese pages only (ARCHITECTURE §7, T63).
const phone = { send: phoneSendAction, verify: phoneVerifyAction }
// The WeChat sign-in hand-off (#h=… on the address), both languages: it signs in an existing
// phone account only, so a spent link falls back to phone sign-in in English too.
const handoff = { read: handoffReadAction, send: handoffSendAction, verify: handoffVerifyAction, phone }

// Sign-in pages are noindex like the rest of the app (建站规格 R6), in both languages, and carry
// no hreflang (ARCHITECTURE §17); the root template adds " | Shotviva" to the title.
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations('auth.login'))('title') }
}

// Static (auth-screens.tsx): the cached HTML carries the form with the defaults (no notice, the
// account page as `next`); the browser then fills in ?next= and ?error=. A signed-in visitor is
// redirected by the proxy (core/auth/guest-gate.ts).
export default async function LoginPage() {
  const locale = await currentLocale()
  const form = {
    action: loginAction,
    google: { action: googleAction, mainlandNote: locale === 'zh' || ('zone' as const) },
    resendAction: resendSignupAction,
    sender,
    phone: locale === 'zh' ? phone : undefined,
    handoff,
  }
  return (
    <ClientMessages keys={ROUTE_MESSAGES.auth}>
      <LoginScreen {...form} locale={locale} connectPath={CONNECT_PAGE_PATH} />
    </ClientMessages>
  )
}
