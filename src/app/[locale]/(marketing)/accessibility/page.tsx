import type { Metadata } from 'next'

import { LegalPageView } from '@/core/content'
import { currentLocale } from '@/core/i18n/server'
import { pageMetadata } from '@/core/seo'
import { accessibilityPageIn } from '@/site/content'
import { site } from '@/site/site.config'

// The statement is drawn like the legal pages, so it takes their sheet; unlike them it has a
// /zh version and is not one of the pills under their titles.
import '../legal.css'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale()
  return pageMetadata(site, accessibilityPageIn(locale), locale)
}

export default async function AccessibilityPage() {
  const locale = await currentLocale()
  return <LegalPageView page={accessibilityPageIn(locale)} nav={[]} email={site.brand.contactEmail} locale={locale} />
}
