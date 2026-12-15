export {
  defineContentPage,
  defineHomePage,
  pageGate,
  pagePath,
  type Bill,
  type BillLine,
  type BillTotal,
  type CardVisual,
  type ContentPage,
  type CostBills,
  type EditCase,
  type EditCases,
  type SpaceCase,
  type SpaceCases,
  type ExplainedText,
  type Fact,
  type FaqItem,
  type AnswerSteps,
  type FaqTable,
  type FactsTable,
  type FaqTableRow,
  type HeadedText,
  type HeroBlock,
  type HeroStripBlock,
  type HeroStripItem,
  type LiveHeroPair,
  type HeroScene,
  type HomeFaq,
  type HomePage,
  type ImageRef,
  type LandingParts,
  type PageBasics,
  type PickerTile,
  type PlanCard,
  type PlanStrip,
  type RelatedLink,
  type SectionHeadings,
  type ShootDemo,
  type ShootResult,
  type SizeTier,
  type TemplateCard,
  type TemplateCategory,
  type TopicCard,
  type TopicSection,
  type WishExample,
  type WishlistPromo,
} from './page-content'
export { LIMITS, countWords, validateContentPage } from './validate-page'
export { ContentPageView } from './content-page-view'
export { HomePageView } from './home-page-view'
export type { FeaturedSections, TemplateLookup, TemplateMedia } from './blocks/template-grid'
export { FactsSection } from './blocks/facts-section'
export { FaqSection } from './blocks/faq-section'
export { CreditBuys, type CreditBuysBlock } from './blocks/credit-buys'
export { PricingHero, type PricingHeroText } from './blocks/pricing-hero'
export { SiteFooter, type FooterLink } from './blocks/site-footer'
export {
  defineLegalPage,
  formatLegalDate,
  type LegalBlock,
  type LegalLink,
  type LegalNavItem,
  type LegalPage,
  type LegalSection,
  type LegalText,
} from './legal/legal-page'
export { LegalPageView } from './legal/legal-page-view'
export { legalPlainText } from './legal/legal-plain-text'
export { NavAccount } from './blocks/nav-account'
export { NotFoundView } from './blocks/not-found-view'
export { PROBLEM_GHOST, PROBLEM_PRIMARY, ProblemView } from './blocks/problem-view'
export { TryTemplates, type TryTemplate } from './blocks/try-templates'
