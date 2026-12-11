import type { FooterLink } from '@/core/content'

import { site } from '../../site.config'
import { acceptableUsePage } from './acceptable-use'
import { accessibilityPage } from './accessibility'
import { privacyPage } from './privacy'
import { refundPolicyPage } from './refund-policy'
import { termsPage } from './terms'

// Legal pages (T19). Each has its own route under app/(marketing); none is in the keyword
// map CSV, so the global indexing switch renders all of them noindex (AGENTS §9).
export const legalPages = [termsPage, privacyPage, refundPolicyPage, acceptableUsePage] as const

// "Contact" is a mailto to the public support address (Owner 2026-11-29): the footer never links
// to a sign-in page (建站规格 R8), and /account?help=new needs one.
export const contactLink: FooterLink = { href: `mailto:${site.brand.contactEmail}`, label: 'Contact' }

export const footerLinks: readonly FooterLink[] = [
  ...legalPages.map((page) => ({ href: page.path, label: page.label })),
  { href: accessibilityPage.path, label: accessibilityPage.label },
  contactLink,
]

export { acceptableUsePage, accessibilityPage, privacyPage, refundPolicyPage, termsPage }
export { WECHAT_PAY_LEGAL_EDITS, withWechatPay } from './wechat-pay'
