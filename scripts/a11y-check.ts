/**
 * axe-core over the public pages of a running build, at desktop and phone widths. Fails on any
 * WCAG 2.0 / 2.1 level A or AA violation that ALLOWED does not name. Run by the build job in
 * .github/workflows/ci.yml, against the server its SEO checks already started.
 *
 *   pnpm build && pnpm start &
 *   pnpm a11y:check http://localhost:3000
 *
 * The CI build has no database: the catalogue sections are empty and the blog has no posts, so
 * template cards, the signed-in app and a blog article are not covered here. /generate and
 * /wishlist send a signed-out visitor to /login, which is what is scanned for them.
 *
 * Browser: Playwright's headless Chromium (`pnpm exec playwright-core install
 * chromium-headless-shell`); CI sets A11Y_BROWSER_CHANNEL=chrome for the runner's own Chrome.
 * A11Y_BROWSER_PATH points at another headless Chromium binary instead.
 * Nothing outside the server under test is requested.
 */
import { AxeBuilder } from '@axe-core/playwright'
import { chromium, type Browser, type Page } from 'playwright-core'

const PAGES = [
  '/',
  '/zh',
  '/pricing',
  '/zh/pricing',
  '/accessibility',
  '/zh/accessibility',
  '/ai-restaurant-menu',
  '/blog',
  '/login',
]

// A signed-out visit to these must still land on the sign-in page scanned above. If one starts to
// render signed out, this fails: move it to PAGES.
const GATED = ['/generate', '/wishlist']

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 375, height: 812, isMobile: true, hasTouch: true },
]

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

// Known failures that are not fixed yet: one rule on one selector, with the reason. A rule is never
// switched off as a whole. Each entry is also listed in the statement's limitations or a follow-up.
type Allowed = { rule: string; selector: string; reason: string }
const ALLOWED: readonly Allowed[] = []

type Finding = { page: string; width: number; rule: string; target: string; help: string }

// Entry animations fade text in; scanning mid-fade reads a lower contrast than the page has.
async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => animation.playState !== 'running' || animation.effect?.getTiming().iterations === Infinity),
  )
}

async function allowed(page: Page, rule: string, target: string): Promise<boolean> {
  for (const entry of ALLOWED) {
    if (entry.rule !== rule) continue
    if (await page.evaluate(([node, selector]) => document.querySelector(node)?.matches(selector) === true, [target, entry.selector] as const)) return true
  }
  return false
}

async function scan(browser: Browser, origin: string, viewport: (typeof WIDTHS)[number]): Promise<Finding[]> {
  const { width, height, isMobile, hasTouch } = viewport
  const context = await browser.newContext({ viewport: { width, height }, isMobile, hasTouch, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/New_York' })
  await context.route((url) => url.origin !== origin && url.protocol.startsWith('http'), (route) => route.abort())
  const page = await context.newPage()
  const findings: Finding[] = []
  const open = async (path: string) => {
    const response = await page.goto(`${origin}${path}`)
    if (!response?.ok()) throw new Error(`${path} answered ${response?.status() ?? 'nothing'}`)
    await settle(page)
    return new URL(page.url()).pathname
  }

  for (const path of GATED) {
    const landed = await open(path)
    if (landed !== '/login') throw new Error(`${path} no longer redirects to /login (landed on ${landed}); add it to PAGES`)
  }
  for (const path of PAGES) {
    const landed = await open(path)
    if (landed !== path) throw new Error(`${path} redirected to ${landed}`)
    const { violations } = await new AxeBuilder({ page })
      // label-content-name-mismatch (WCAG 2.5.3) is marked experimental in axe: asked for by name.
      .options({ runOnly: { type: 'tag', values: TAGS }, rules: { 'label-content-name-mismatch': { enabled: true } } })
      .analyze()
    for (const violation of violations) {
      for (const node of violation.nodes) {
        const target = node.target.join(' ')
        if (!(await allowed(page, violation.id, target))) findings.push({ page: path, width, rule: violation.id, target, help: violation.help })
      }
    }
  }
  await context.close()
  return findings
}

async function main() {
  const origin = new URL(process.argv[2] ?? 'http://localhost:3000').origin
  const started = Date.now()
  const browser = await chromium.launch({ channel: process.env.A11Y_BROWSER_CHANNEL || undefined, executablePath: process.env.A11Y_BROWSER_PATH || undefined })
  try {
    // One context per width, side by side.
    const findings = (await Promise.all(WIDTHS.map((viewport) => scan(browser, origin, viewport)))).flat()
    for (const found of findings) console.error(`${found.page} @${found.width}  ${found.rule}  ${found.target}\n    ${found.help}`)
    const seconds = Math.round((Date.now() - started) / 1000)
    console.log(`axe: ${PAGES.length} pages × ${WIDTHS.length} widths in ${seconds}s, ${findings.length} violation(s), ${ALLOWED.length} allowed`)
    if (findings.length > 0) process.exitCode = 1
  } finally {
    await browser.close()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
