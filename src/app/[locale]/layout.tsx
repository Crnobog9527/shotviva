import type { Metadata, Viewport } from 'next'
import { Suspense } from 'react'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'
import { locale as rootLocale } from 'next/root-params'

import { A7sHead } from '@/core/analytics/a7s/head'
import { ConsentSlot } from '@/core/analytics/browser'
import { SignupCodeResult } from '@/core/auth/signup-result'
import { UpdateSlot } from '@/core/app-update'
import { ServiceWorkerSlot } from '@/core/offline'
import { registersServiceWorker } from '@/core/offline/server'
import { htmlLang, isLocale, pickMessages } from '@/core/i18n'
import { TranslatedPathsProvider } from '@/core/i18n/ui'
import { rootMetadata, ShortcutTitleSync } from '@/core/seo'
import { foodSwitches, serviceWorkerEnabled, serviceWorkerShellEnabled } from '@/core/system-settings'
import { foodSwitchedOff } from '@/core/templates/food-toggle-keys'
import { FoodTogglesProvider } from '@/core/templates/offered-toggles'
import { GeistFonts } from '@/core/ui/geist-fonts'
import { MiSansStylesheet } from '@/core/ui/misans-stylesheet'
import { site } from '@/site/site.config'

import { ROUTE_MESSAGES } from './client-message-keys'


// Default robots is noindex; only paths in site.indexing opt in (core/seo/indexing.ts). The web
// app manifest follows the language (T65).
export async function generateMetadata(): Promise<Metadata> {
  const locale = await rootLocale()
  return rootMetadata(site, isLocale(locale) ? locale : site.locales.default)
}

// viewport-fit=cover so fixed bars can pad with env(safe-area-inset-*) (DESIGN §8.5).
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0B0A09',
  colorScheme: 'dark',
}

// One tree for both languages (ARCHITECTURE §17): `en` is served unprefixed by the proxy's
// locale router, `zh` under /zh. The proxy never forwards any other first segment here.
export function generateStaticParams() {
  return site.locales.enabled.map((locale) => ({ locale }))
}


export default async function RootLayout({ children }: LayoutProps<'/[locale]'>) {
  const locale = await rootLocale()
  // Only what this layout's own slots and the root error panel read: each group layout and page
  // below hands its own client components what they read (client-message-keys.ts).
  const messages = pickMessages(await getMessages(), ROUTE_MESSAGES.root)
  const lang = isLocale(locale) ? locale : site.locales.default
  // 优化摆盘 and 优化器皿 are each offered only while its site-wide switch is on (cached, own tag).
  const [food, serviceWorker, shell] = await Promise.all([foodSwitches(), serviceWorkerEnabled(), serviceWorkerShellEnabled()])
  // Worked out here, so the switch logic stays off every page's JS (scripts/js-budget.ts).
  const foodOffer = foodSwitchedOff(food)
  return (
    <html lang={htmlLang(lang)} className="h-full antialiased">
      <head>
        {/* A7s analytics, once for every page (core/analytics/a7s/head.tsx). */}
        <A7sHead />
      </head>
      <body className="flex min-h-full flex-col">
        {/* Geist and Instrument Serif faces on one host, with its preconnect (core/ui/geist-fonts.tsx). */}
        <GeistFonts />
        {/* Chinese pages fetch MiSans right after the first paint (misans-stylesheet.tsx); English
            headings fetch Instrument Serif when they are laid out (core/ui/geist-fonts.tsx). */}
        {lang === 'zh' ? <MiSansStylesheet /> : null}
        <NextIntlClientProvider messages={messages}>
          <TranslatedPathsProvider paths={site.locales.zhPaths}>
            <FoodTogglesProvider offer={foodOffer}>{children}</FoodTogglesProvider>
            {/* The analytics cookie bar, for EU/EEA/UK/CH visitors who have not answered (T70). */}
            <ConsentSlot />
            {/* "Shotviva has been updated" with Refresh, on every page (T90). */}
            <Suspense fallback={null}>
              <SignupCodeResult />
              <UpdateSlot />
              {/* Content-hashed scripts, styles and fonts kept on the phone (core/offline). */}
              <ServiceWorkerSlot production={registersServiceWorker()} enabled={serviceWorker} shell={shell} />
            </Suspense>
            {/* Huawei Browser names a home-screen shortcut after the live page title (core/seo/shortcut-title.ts). */}
            <ShortcutTitleSync name={site.brand.name} />
          </TranslatedPathsProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
