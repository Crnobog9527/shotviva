import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { AnswerStepsSection } from './blocks/answer-steps'
import { CaseZoom } from './blocks/case-zoom'
import { CompareSection } from './blocks/compare-section'
import { CostBillsSection } from './blocks/cost-bills'
import { EditCasesSection } from './blocks/edit-cases'
import { FaqSection } from './blocks/faq-section'
import { HomeHero } from './blocks/home-hero'
import { FactCards } from './blocks/home-sections'
import { RelatedLinks } from './blocks/related-links'
import { ShootSection } from './blocks/shoot-section'
import { TemplateGrid, type FeaturedSections } from './blocks/template-grid'
import type { ContentPage } from './page-content'

type Props = {
  page: ContentPage
  // Hides links into switched-off modules (ARCHITECTURE §2: not in nav).
  isLinkEnabled: (href: string) => boolean
  // The featured templates in this page's categories, with their covers and prices (T53).
  templates: FeaturedSections
  // The first-screen generator (modules/image), opening on the page's template.
  generator: ReactNode
  // The wishlist is open: the template section ends with the way to request one (Owner 2026-11-25).
  requestLink?: boolean
}

// One skeleton for every SEO landing page (design/comps-v3-b/landing.html, ARCHITECTURE §12,
// 建站规格 R10): hero + direct answer + generator → the optional question-and-steps block (SEO
// request #08) → the optional "full shoot" demo → the optional
// edit cases (each case photo opens a large view: CaseZoom) → the page's template categories → facts → the two bills → the optional comparison
// table → FAQ → related pages.
// No visible breadcrumbs (DESIGN §8); the BreadcrumbList JSON-LD stays.
export function ContentPageView({ page, isLinkEnabled, templates, generator, requestLink = false }: Props) {
  const t = useTranslations('marketing')
  const zoom = useTranslations('marketing.zoom')
  const headings = page.headings ?? {}
  const { landing } = page
  return (
    <article className="mk-home mk-w">
      <HomeHero page={page} generator={generator} zoom />
      {landing.steps ? <AnswerStepsSection steps={landing.steps} /> : null}
      {landing.shoot ? <ShootSection shoot={landing.shoot} /> : null}
      {landing.edits ? <EditCasesSection edits={landing.edits} zoom /> : null}
      {landing.templates ? <TemplateGrid grid={landing.templates} sections={templates} isLinkEnabled={isLinkEnabled} requestLink={requestLink} /> : null}
      <FactCards facts={page.facts} heading={headings.facts ?? t('facts')} note={landing.factsNote} sizes={landing.factsTable} />
      <CostBillsSection bills={page.costBills} />
      {landing.compare ? <CompareSection compare={landing.compare} /> : null}
      <FaqSection faq={page.faq} heading={headings.faq} isLinkEnabled={isLinkEnabled} variant="accordion" />
      <RelatedLinks heading={headings.related ?? t('related')} links={page.related.filter((link) => isLinkEnabled(link.href))} variant="cards" />
      <CaseZoom labels={{ title: zoom('title'), close: zoom('close'), switch: zoom('switch') }} />
    </article>
  )
}
