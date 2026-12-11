import '../../globals-public.css'

import { AnnouncementBanner } from '@/core/announcements'
import { ClientMessages, currentLocale } from '@/core/i18n/server'
import { NoLinkPrefetch } from '@/core/i18n/ui'
import { LivingBackground } from '@/core/ui/living-background'
import { SkipLink, SkipTarget } from '@/core/ui/skip-link'

import { MarketingFooter, MarketingHeader } from '../marketing-chrome'
import { ROUTE_MESSAGES } from '../client-message-keys'

export default async function NotFoundLayout({ children }: { children: React.ReactNode }) {
  const locale = await currentLocale()
  return (
    <ClientMessages keys={ROUTE_MESSAGES.chrome}>
      <NoLinkPrefetch>
        <SkipLink />
        <AnnouncementBanner />
        <MarketingHeader locale={locale} homeOnly />
        <main className="flex flex-1 flex-col">
          <SkipTarget />
          {children}
        </main>
        <MarketingFooter locale={locale} homeOnly />
        <LivingBackground />
      </NoLinkPrefetch>
    </ClientMessages>
  )
}
