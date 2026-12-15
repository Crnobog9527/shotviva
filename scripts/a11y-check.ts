/**
 * axe-core over a running build, at desktop and phone widths. Fails on any WCAG 2.0 / 2.1 level A
 * or AA violation that ALLOWED does not name. Two modes, both run by .github/workflows/ci.yml:
 *
 *   pnpm a11y:check http://localhost:3000              # public pages (build job, no database)
 *   pnpm a11y:check http://localhost:3000 --signed-in  # the app signed in (a11y job, local Supabase)
 *
 * The build job has no database: the catalogue sections are empty and the blog has no posts, so
 * template cards and a blog article are not covered by the first mode. /generate and /wishlist send
 * a signed-out visitor to /login, which is what is scanned for them there.
 *
 * --signed-in scans the app as a member (scripts/a11y-app.ts): Create with the creation dialog,
 * the paywall and the payment method sheet, Photos, Account and every sheet it opens, Help &
 * feedback after an empty submit, and pricing. Each dialog is opened from the
 * keyboard and closed with Escape, and focus must come back to the control that opened it (WCAG
 * 2.4.3). It needs the local stack's NEXT_PUBLIC_SUPABASE_URL, SUPABASE_DB_URL and
 * SUPABASE_SERVICE_ROLE_KEY, and refuses any that is not on this machine (scripts/a11y-local.ts).
 * Its templates are seeded before the server starts (pnpm a11y:seed), so the catalogue has them.
 *
 * Browser: Playwright's headless Chromium (`pnpm exec playwright-core install
 * chromium-headless-shell`); CI sets A11Y_BROWSER_CHANNEL=chrome for the runner's own Chrome.
 * A11Y_BROWSER_PATH points at another headless Chromium binary instead.
 * Nothing outside the server under test is requested.
 */
import { AxeBuilder } from '@axe-core/playwright'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core'

import { ADMIN_SCENARIOS, makeAdmin, scanUser, SCENARIOS, openWithKeyboard, type ScanKit, type ScanUser } from './a11y-app'
import { localStack } from './a11y-local'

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

// Every state axe ran on, printed at the end, so a scenario that silently stops early shows.
const scanned = new Set<string>()

async function axeFindings(page: Page, label: string, width: number): Promise<Finding[]> {
  scanned.add(label)
  const { violations } = await new AxeBuilder({ page })
    // label-content-name-mismatch (WCAG 2.5.3) is marked experimental in axe: asked for by name.
    .options({ runOnly: { type: 'tag', values: TAGS }, rules: { 'label-content-name-mismatch': { enabled: true } } })
    .analyze()
  const findings: Finding[] = []
  for (const violation of violations) {
    for (const node of violation.nodes) {
      const target = node.target.join(' ')
      if (!(await allowed(page, violation.id, target))) findings.push({ page: label, width, rule: violation.id, target, help: violation.help })
    }
  }
  return findings
}

// Phone widths only: nothing may be wider than the screen, neither the page nor an open dialog
// (a dialog clips what overflows, so the page alone never shows it). Scroll areas (tab strips,
// tables) scroll on purpose and are not counted.
async function overflowFindings(page: Page, label: string, width: number): Promise<Finding[]> {
  if (width >= 768) return []
  const wide = await page.evaluate(() => {
    const out: string[] = []
    const root = document.documentElement
    if (root.scrollWidth > root.clientWidth + 1) out.push(`page ${root.scrollWidth}px > ${root.clientWidth}px`)
    for (const layer of document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')) {
      if (!layer.offsetParent && getComputedStyle(layer).position !== 'fixed') continue
      if (/(auto|scroll)/.test(getComputedStyle(layer).overflowX)) continue
      if (layer.scrollWidth > layer.clientWidth + 1) out.push(`dialog "${layer.querySelector('h2')?.textContent?.slice(0, 30) ?? '?'}" ${layer.scrollWidth}px > ${layer.clientWidth}px`)
    }
    return out
  })
  return wide.map((target) => ({ page: label, width, rule: 'overflow-x', target, help: 'Nothing may be wider than a phone screen (WCAG 1.4.10 reflow)' }))
}

async function newContext(browser: Browser, origin: string, viewport: (typeof WIDTHS)[number]): Promise<BrowserContext> {
  const { width, height, isMobile, hasTouch } = viewport
  const context = await browser.newContext({ viewport: { width, height }, isMobile, hasTouch, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-US', timezoneId: 'America/New_York' })
  await context.route((url) => url.origin !== origin && url.protocol.startsWith('http'), (route) => route.abort())
  return context
}

async function visitor(page: Page, origin: string) {
  return async (path: string) => {
    const response = await page.goto(`${origin}${path}`)
    if (!response?.ok()) throw new Error(`${path} answered ${response?.status() ?? 'nothing'}`)
    await settle(page)
    return new URL(page.url()).pathname
  }
}

async function scanPublic(browser: Browser, origin: string, viewport: (typeof WIDTHS)[number]): Promise<Finding[]> {
  const context = await newContext(browser, origin, viewport)
  const page = await context.newPage()
  const open = await visitor(page, origin)
  const findings: Finding[] = []
  for (const path of GATED) {
    const landed = await open(path)
    if (landed !== '/login') throw new Error(`${path} no longer redirects to /login (landed on ${landed}); add it to PAGES`)
  }
  for (const path of PAGES) {
    const landed = await open(path)
    if (landed !== path) throw new Error(`${path} redirected to ${landed}`)
    findings.push(...(await axeFindings(page, path, viewport.width)), ...(await overflowFindings(page, path, viewport.width)))
  }
  await context.close()
  return findings
}

const describe = () =>
  document.activeElement === document.body || document.activeElement === null
    ? '<body>'
    : `${document.activeElement.tagName.toLowerCase()} "${(document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent ?? '').trim().slice(0, 40)}"`

// The site's own email-link landing sets the session cookie and redirects. One context at a time:
// a new link for the account expires the one before it.
async function signIn(browser: Browser, origin: string, viewport: (typeof WIDTHS)[number], user: ScanUser): Promise<Page> {
  const context = await newContext(browser, origin, viewport)
  const page = await context.newPage()
  await page.goto(await user.link('/account'))
  await settle(page)
  if (new URL(page.url()).pathname !== '/account') throw new Error(`sign-in landed on ${new URL(page.url()).pathname}`)
  return page
}

async function scanSignedIn(page: Page, origin: string, width: number, scenarios = SCENARIOS): Promise<Finding[]> {
  const findings: Finding[] = []
  const go = await visitor(page, origin)
  const kit: ScanKit = {
    page,
    async visit(path) {
      const landed = await go(path)
      // A query (the admin dialog's ?user=) stays out of the comparison: only the page counts.
      if (landed !== new URL(path, origin).pathname) throw new Error(`${path} redirected to ${landed} while signed in`)
    },
    async scan(label) {
      await settle(page)
      findings.push(...(await axeFindings(page, label, width)), ...(await overflowFindings(page, label, width)))
    },
    async dialog(label, opener, inside) {
      await opener.waitFor()
      const before = await page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').count()
      const mounted = () => page.evaluate(() => document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length)
      const beforeMounted = await mounted()
      await openWithKeyboard(page, opener)
      await settle(page)
      // Focus moves into what opened, so Tab stays in it (vaul's phone drawers left it behind).
      // Some load their content first (the Graylum intro, Delete account): up to 2s.
      const into = await page
        .waitForFunction(
          () => {
            const layers = document.querySelectorAll('[role="dialog"], [role="alertdialog"]')
            return layers[layers.length - 1]?.contains(document.activeElement) ?? false
          },
          undefined,
          { timeout: 2000, polling: 50 },
        )
        .then(() => true, () => false)
      if (!into) {
        const where = await page.evaluate(() => {
          const layers = [...document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')]
          return layers.map((layer) => `${layer.getAttribute('data-state')}:${layer.querySelector('h2')?.textContent?.slice(0, 30) ?? '?'}:${layer.querySelectorAll('button:not([disabled]), input, a[href]').length}`).join(' | ')
        })
        findings.push({ page: label, width, rule: 'focus-into', target: `${await page.evaluate(describe)} (dialogs: ${where})`, help: 'Opening a dialog must move focus into it (WCAG 2.4.3)' })
      }
      findings.push(...(await axeFindings(page, label, width)), ...(await overflowFindings(page, label, width)))
      if (inside) await inside(page.locator('[role="dialog"]:visible').last())
      const handle = await opener.elementHandle()
      // Escape closes the top layer; a step inside may have left one above it (the paywall over
      // the creation dialog, say), and each one's own return is checked on the way down.
      const open = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible')
      // With motion on, so a closing dialog stays mounted through its exit animation.
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      // Layers above the last one close fully first: a dialog still animating out is the top layer,
      // so Radix gives a second Escape to it rather than to the one below.
      for (let layers = await open.count(); layers > before + 1; layers--) {
        await page.keyboard.press('Escape')
        await settle(page)
      }
      await page.keyboard.press('Escape')
      // Back while the closing dialog is still mounted (its exit animation), not once it has gone,
      // which is when Radix's own return runs. Timed by the page, not the clock: a busy runner is
      // slow at both.
      const back = handle
        ? await page
            .waitForFunction(
              ([element, floor]) => (element === document.activeElement ? document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length > floor : false),
              [handle, beforeMounted] as const,
              { timeout: 2000, polling: 'raf' },
            )
            .then((result) => result.jsonValue(), () => false)
        : false
      // Let the exit finish with motion still on (vaul's 500ms): cutting a drawer's transition short
      // leaves it mounted, closed, over the page. A fixed wait, as motion-on pages keep animating.
      await page.waitForTimeout(700)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await settle(page)
      if (!back) findings.push({ page: label, width, rule: 'focus-return', target: await page.evaluate(describe), help: 'Closing the dialog must return focus to the control that opened it (WCAG 2.4.3)' })
    },
  }
  for (const scenario of scenarios) {
    try {
      await scenario.run(kit)
    } catch (error) {
      throw new Error(`${scenario.name} @${width}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  await page.context().close()
  return findings
}

async function main() {
  const origin = new URL(process.argv[2] ?? 'http://localhost:3000').origin
  const signedIn = process.argv.includes('--signed-in')
  const started = Date.now()
  const stack = signedIn ? localStack(origin) : null
  const user = stack ? await scanUser(stack) : null
  // A second account, an admin with a long address, for the admin dialogs (ADMIN_SCENARIOS).
  const adminUser = stack ? await scanUser(stack, 'a11y-admin-with-a-long-address-for-reflow') : null
  if (stack && adminUser) await makeAdmin(stack.dbUrl, adminUser.id)
  const browser = await chromium.launch({ channel: process.env.A11Y_BROWSER_CHANNEL || undefined, executablePath: process.env.A11Y_BROWSER_PATH || undefined })
  try {
    // One context per width, side by side.
    const signedIn: Page[] = []
    for (const viewport of user ? WIDTHS : []) signedIn.push(await signIn(browser, origin, viewport, user!))
    const admins: Page[] = []
    for (const viewport of adminUser ? WIDTHS : []) admins.push(await signIn(browser, origin, viewport, adminUser!))
    const runs = user
      ? [
          ...signedIn.map((page, at) => scanSignedIn(page, origin, WIDTHS[at]!.width)),
          ...admins.map((page, at) => scanSignedIn(page, origin, WIDTHS[at]!.width, ADMIN_SCENARIOS(adminUser!.id))),
        ]
      : WIDTHS.map((viewport) => scanPublic(browser, origin, viewport))
    const findings = (await Promise.all(runs)).flat()
    console.log(`scanned: ${[...scanned].join(' | ')}`)
    for (const found of findings) console.error(`${found.page} @${found.width}  ${found.rule}  ${found.target}\n    ${found.help}`)
    const seconds = Math.round((Date.now() - started) / 1000)
    const scope = user ? `${SCENARIOS.length} signed-in and ${ADMIN_SCENARIOS('').length} admin scenarios` : `${PAGES.length} pages`
    console.log(`axe: ${scope} × ${WIDTHS.length} widths in ${seconds}s, ${findings.length} violation(s), ${ALLOWED.length} allowed`)
    if (findings.length > 0) process.exitCode = 1
  } finally {
    await browser.close()
    await user?.remove()
    await adminUser?.remove()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
