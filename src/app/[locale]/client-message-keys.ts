// The messages each route segment hands its client components (core/i18n/client-messages.ts):
// a namespace ('paywall') or one subtree of a namespace ('app.workspace'). A segment's
// <ClientMessages keys={…}> replaces the provider above it for everything it renders, so a set
// lists all its subtree reads, and a page's HTML and each navigation's RSC payload carry that
// instead of the whole client catalogue (about 49 KB raw on /zh before, 2026-12-10). A segment
// without one renders under its parent's. route-messages.test.ts walks every route's client code,
// lazy dialogs and sheets included, and fails when a key it reads is not handed to it.
const paywall = ['paywall', 'app.tiers', 'app.sheet', 'app.errors', 'app.accountCodes'] as const
const options = [...paywall, 'app.workspace', 'app.sizes', 'app.units', 'app.creditsUnit', 'app.creditsPerSet'] as const
const batch = [...options, 'app.gated', 'app.matrix', 'app.tabs', 'app.batchSave', 'app.batchZip'] as const
const catalogue = [...batch, 'app.create', 'app.form', 'app.favorites'] as const
const viewer = [
  ...options, 'app.tabs', 'app.batchSave', 'app.batchZip', 'app.wait', 'app.notify', 'app.balance',
  'app.credits', 'app.template', 'app.edit', 'app.result', 'app.generateDialog', 'app.work', 'app.workShare',
] as const

export const ROUTE_MESSAGES = {
  // The root layout's own slots (cookie bar, "updated", the sign-up code notice) and the root error
  // panel, which renders inside it.
  root: ['consent', 'appUpdate', 'app.signupCodes', 'pageError'],
  // The marketing, sign-in and 404 layouts: header and footer (language menu and hint, cookie
  // settings), and the group's error panel, which renders inside the layout.
  chrome: ['footer', 'locale', 'pageError'],
  // The 404 panel with its template tiles.
  notFound: ['marketing', 'notFound'],
  // Home and landing pages: the generator, its template picker and sheets, the paywall it opens.
  generator: [
    'home',
    'marketing',
    'pageError',
    'paywall',
    'app.workspace',
    'app.template',
    'app.series',
    'app.share',
    'app.form',
    'app.favorites',
    'app.generateDialog',
    'app.sheet',
    'app.sizes',
    'app.units',
    'app.credits',
    'app.creditsUnit',
    'app.creditsPerSet',
    'app.balance',
    'app.tiers',
    'app.errors',
    'app.accountCodes',
  ],
  pricing: paywall,
  // Sign-in, sign-up and password reset.
  auth: ['auth', 'app.errors', 'app.signupCodes'],
  // A template's page and a shared template: the sample viewer and the sign-up prompt.
  template: ['home', 'auth', 'app.template', 'app.sheet', 'app.errors', 'app.signupCodes'],
  // A shared work.
  workShare: ['app.template'],

  // The app frame stays mounted across tabs. Its error boundary, notices and paywall live here.
  appShell: [...paywall, 'app.tabs', 'app.photos', 'app.notify', 'app.wishlist', 'app.states'],
  // /generate and the offline shell render the same catalogue.
  create: [
    ...catalogue, 'app.photos', 'app.series', 'app.template', 'app.templateShare', 'app.share',
    'app.balance', 'app.poster', 'app.weekly', 'app.generateDialog',
  ],
  batch: catalogue,
  workspace: [...viewer, 'app.gated', 'app.matrix'],
  // Both the grid and the deep link sit inside the persistent viewer.
  photos: [...viewer, 'app.photos', 'app.states', 'app.poster'],
  account: [
    ...paywall, 'auth', 'locale', 'partner', 'footer', 'consent', 'app.tabs', 'app.account',
    'app.giftClaim', 'app.weekly', 'app.org', 'app.support',
  ],
  enterprise: ['app.org', 'app.errors', 'app.sheet'],
  enterpriseWorks: ['app.org', 'app.sheet'],
  join: ['app.org', 'app.errors'],
  connect: [...paywall, 'locale', 'partner', 'footer'],
  newWish: ['app.wishlist', 'app.errors', 'app.workspace'],
  tickets: ['app.support', 'app.errors'],
  // 需求审核: 标记已做出's template picker is batch create's (search, category chips, sheet).
  wishReview: ['app.matrix', 'app.create', 'app.sheet', 'app.favorites'],
  templatePreview: [...options, 'app.series', 'app.template', 'app.favorites', 'app.share', 'app.balance', 'app.poster'],
} as const satisfies Record<string, readonly string[]>
