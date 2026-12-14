import type { LegalSection } from '@/core/content'

import { entity } from './shared'

// Privacy Policy, part 2: who we share with, analytics and cookies (cookies by region, T70),
// error reports, and the Graylum connection (ARCHITECTURE §14, §16, TASKS T19 provider list).

const providers = [
  'Supabase: database and sign-in (accounts, credit records, works and orders).',
  'Cloudflare R2: storage for uploaded photos, created images and Wishlist reference images.',
  'OpenAI: creates images. We send it your photo, the template instructions and the text you entered. OpenAI processes this data under its API terms.',
  'Volcano Engine (Beijing Volcano Engine Technology Co., Ltd., mainland China): creates images for some templates. For those templates we send it your photo, any reference images, the template instructions and the text you entered, and it processes them on its servers in mainland China under its own terms.',
  'Stripe and Link: payments, subscriptions and billing portals. For card purchases where Link is the merchant of record, Link also receives your purchase details as the seller.',
  'Waffo: backup payment provider for one-time payments. To fill in its checkout page we send it your account email address or, if your account has none, the email address from an earlier Waffo payment.',
  'A7s (a7s.ai): website analytics (which pages are visited and where visitors come from), the payments made, and the report of which pages automated clients such as AI crawlers fetch, described in "Analytics and cookies" below.',
  'Sentry: error reports, with email addresses, phone numbers and access tokens removed before they are sent.',
  'Resend: delivers account emails such as email confirmation and password reset.',
  'Vercel: hosts the website and runs our servers.',
  'hCaptcha: bot protection on the sign-up, sign-in and password reset pages (loaded when you open them) and on the business inquiry form. It processes device and interaction data under hCaptcha’s own privacy policy.',
  'Google: sign-in, if you choose "Continue with Google".',
  'An SMS service provider: delivers sign-in codes by text message to mainland China mobile numbers. It receives the phone number and the code.',
] as const

export const privacyShareSections: readonly [LegalSection, ...LegalSection[]] = [
  {
    id: 'share',
    heading: 'Who we share information with',
    blocks: [
      'We share personal information only with service providers that help us run the Service, and only what each one needs for its job:',
      { list: providers },
      'We may also share information if the law requires it, to protect people’s safety or our rights, or as part of a merger, sale or reorganization of our business, in which case this policy continues to apply to it.',
    ],
  },
  {
    id: 'analytics',
    heading: 'Analytics and cookies',
    blocks: [
      'We use A7s to understand how people use the Service: which pages are visited, which websites and campaign links bring visitors, how far down a page people scroll, which links to other websites they follow, and how visitors go on to sign up, create images and buy. For that, our pages also send A7s a short record of a few steps (for example “signed up”, “created an image”, “started checkout”) with details such as the template, the plan and the payment method, never your account ID, email address or name. Its script is loaded from A7s’s servers with each page. Before anything is sent, the script removes everything after a question mark except campaign tags such as utm_source, removes anything after a # sign, reduces the address of the website that linked to us to its domain, and replaces the ID in shared-image and shared-template links with a placeholder. It also sends basic details of your browser and device; A7s uses your IP address to tell the country and to tell people from automated clients, and does not store it. Visits to our admin pages, the pages you use while signed in and organization invitation links are not counted; a step taken on one of them is reported with the name of the section only (for example /generate).',
      'Our servers tell A7s about each payment we receive: its reference, amount and currency, and whether it renews a subscription, with nothing about who paid. They also tell A7s which pages automated clients, such as AI assistants, crawlers and other bots, fetched: the client’s self-declared name, its IP address (used to tell what kind of client it is, not stored) and the page address without anything after a question mark. That report is about the automated client’s request, not about a visitor’s browser.',
      'Whether A7s may keep anything in your browser depends on where you visit from. We tell this from the country of your IP address, which our host provides with each request; we do not keep your IP address for this.',
      {
        list: [
          'Outside the European Union, the European Economic Area, the United Kingdom and Switzerland, the A7s script keeps one random identifier in your browser’s local storage, named a7s_vid, so that a visitor who comes back is counted once. It says nothing about you, and A7s stores only a one-way hash of it. A session cookie named sv_analytics_region, holding only "open", tells our pages that this applies. Our server also keeps a first-party cookie named sv_ft for up to 90 days with the first page you opened on our site, the domain of the website that linked to it and any campaign tags; when you sign up or first sign in, that record is copied onto your account, so we can see which sources bring new accounts.',
          'In the European Union, the European Economic Area, the United Kingdom and Switzerland, we ask first, with a bar at the bottom of the page. Until you choose "Accept", our pages let nothing be sent to A7s and remove the identifier its script may create. If you choose "Necessary only", it stays that way and we do not ask again. Your answer is kept in your browser’s local storage under sv_analytics_consent, and nothing else is stored with it.',
          'Right after you create an account, a cookie named sv_a7s_signup, holding only how you signed up (for example "google") and, if you came from a shared template collection, that collection’s ID, lets the next page report the sign-up; it is removed as soon as that page has read it, and after ten minutes at the latest.',
        ],
      },
      'You can change your choice at any time with "Cookie settings" at the bottom of our pages, wherever you are. Choosing "Necessary only" removes A7s’s identifier and the sv_ft cookie from your browser and stops anything from being sent to A7s. You can also block or delete cookies and site data in your browser’s settings.',
      'What we send to A7s is not linked to your account. Analytics never include your email address, your phone number, the text you entered, your photos, image links or template instructions. We do not record your screen or sessions.',
      'We do not use advertising cookies, tracking pixels or cross-site tracking. Apart from analytics, we use cookies only where they are needed to keep you signed in and, when you pick a language with the language switch, to remember that choice (a cookie named NEXT_LOCALE that holds only "en" or "zh", kept for one year and used for nothing else). Pages run by others, such as Stripe, Link or Waffo checkout, Google sign-in and the hCaptcha check, may set their own cookies under their own policies.',
      'Because we do not sell or share personal information for targeted advertising, there is nothing to opt out of. We still treat a Global Privacy Control signal from your browser as a valid opt-out request.',
    ],
  },
  {
    id: 'errors',
    heading: 'Error reports',
    blocks: [
      'When something breaks, Sentry receives an error report with technical details about the error and your browser, with email addresses, phone numbers and access tokens removed.',
    ],
  },
  {
    id: 'graylum',
    heading: 'Connecting Graylum',
    blocks: [
      `Graylum is another service run by our company. Connecting it is optional. If you connect your ${entity.site} account to Graylum:`,
      {
        list: [
          `${entity.site} shares with Graylum: your ${entity.site} account ID, your display name, how many paid and free credits you have left, and the end date of your membership period, if any.`,
          `Graylum sends ${entity.site} what is needed to create each image you ask for there: the template, the text you entered and, if you add one, a photo. ${entity.site} sends back a link to the created image.`,
          `Images created through Graylum are stored as your works on ${entity.site}, under this policy.`,
          `${entity.site} does not receive your Graylum password or Graylum sign-in tokens.`,
        ],
      },
      'You can disconnect Graylum at any time from your account page. After that, Graylum can no longer use your account. What Graylum does with information on its side is covered by Graylum’s own privacy policy.',
    ],
  },
]
