// The messages each route segment hands its client components (core/i18n/client-messages.ts):
// a namespace ('paywall') or one subtree of a namespace ('app.workspace'). A segment's
// <ClientMessages keys={…}> replaces the provider above it for everything it renders, so a set
// lists all its subtree reads, and a page's HTML and each navigation's RSC payload carry that
// instead of the whole client catalogue (about 49 KB raw on /zh before, 2026-12-10). A segment
// without one renders under its parent's. route-messages.test.ts walks every route's client code,
// lazy dialogs and sheets included, and fails when a key it reads is not handed to it.
// The logged-in app's layout still hands its pages every client namespace (clientMessages).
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
    'app.wait',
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
    'app.photos',
  ],
  pricing: ['paywall', 'app.tiers', 'app.sheet', 'app.errors', 'app.accountCodes'],
  // Sign-in, sign-up and password reset.
  auth: ['auth', 'app.errors', 'app.signupCodes'],
  // A template's page and a shared template: the sample viewer and the sign-up prompt.
  template: ['home', 'auth', 'app.template', 'app.sheet', 'app.errors', 'app.signupCodes'],
  // A shared work.
  workShare: ['app.template'],
} as const satisfies Record<string, readonly string[]>
