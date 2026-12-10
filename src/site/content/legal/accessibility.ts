import { defineLegalPage } from '@/core/content'

import { emailLink, entity, operatorSentence } from './shared'

// The accessibility statement (Owner 2026-12-10). Drawn like a legal page but not one of the
// four: it has a /zh version (site/content/zh/accessibility.ts, keep the two in step). It states
// the target, never conformance. Change ACCESSIBILITY_UPDATED with either text.
export const ACCESSIBILITY_UPDATED = '2026-12-10'

export const accessibilityPage = defineLegalPage({
  path: '/accessibility',
  title: `Accessibility Statement | ${entity.site}`,
  description: `How ${entity.site} is working towards WCAG 2.1 AA, the limitations we know about and how to tell us about a problem.`,
  h1: 'Accessibility statement',
  label: 'Accessibility',
  lastUpdated: ACCESSIBILITY_UPDATED,
  intro: [
    operatorSentence,
    `We want everyone to be able to use ${entity.site}, including people who use a screen reader, only a keyboard, screen magnification or other assistive technology.`,
  ],
  sections: [
    {
      id: 'standard',
      heading: 'The standard we are working towards',
      blocks: ['Our target is level AA of the Web Content Accessibility Guidelines (WCAG) 2.1. We are not there on every page yet, and we are still improving the site.'],
    },
    {
      id: 'work',
      heading: 'What we are doing',
      blocks: [
        {
          list: [
            'Checking pages with automated accessibility tools and fixing the problems they find.',
            'Running those checks on signed-in pages too (creating, your account, your creations and buying credits) at desktop and phone sizes, and walking the create and buy steps with a keyboard.',
            'Announcing upload errors and the progress of a creation to screen readers.',
            'Making the site usable with a keyboard, with a visible focus outline and a link that skips to the main content.',
            'Giving images on our pages a text alternative.',
            'Turning off decorative animation when your device asks for reduced motion.',
          ],
        },
      ],
    },
    {
      id: 'limitations',
      heading: 'Known limitations',
      blocks: [
        {
          list: [
            'Payment pages are run by Stripe and Waffo, and sign-in with Google is run by Google. We do not control how accessible those pages are.',
            'Images created with AI, including your own results, do not come with a written description of what they show.',
            'We have not yet tested the whole journey (upload a photo, choose a template, create, download and pay) with screen readers.',
            'The wishlist is not yet part of our automated checks.',
          ],
        },
        'If any of these stops you from doing something, contact us and we will try to help you another way.',
      ],
    },
    {
      id: 'feedback',
      heading: 'Tell us about a problem',
      blocks: [
        ['Email us at ', emailLink, '. If you have an account, you can also use Help & feedback on your account page.'],
        'It helps if you tell us the page address, what you were trying to do, and the device, browser and assistive technology you use.',
        'We aim to reply within 2 working days.',
      ],
    },
  ],
})
