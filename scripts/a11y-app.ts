/**
 * The signed-in part of the accessibility scan (pnpm a11y:check <origin> --signed-in): the app a
 * member sees, with its dialogs and sheets open and its forms after an empty submit. Run by CI's
 * a11y job against a build that talks to the job's own local Supabase (scripts/a11y-local.ts
 * refuses anything that is not on this machine).
 *
 * Signing in uses no switch in the app: a throwaway account is made with the local stack's Admin
 * API and opens the same one-time email link (/auth/confirm) that `pnpm qa:login` prints for the
 * test site. Nothing is paid for: the purchase flow stops at the payment method choice, before
 * Waffo or Stripe, and no photo is generated.
 */
import { randomUUID } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'

import { Client } from 'pg'
import type { Locator, Page } from 'playwright-core'

import { withDbTiers } from '../src/core/templates/db-resolution'
import { buildLoginUrl } from './qa/login-link'
import type { LocalStack } from './a11y-local'

// Two published templates in an existing category (pets, migration 0580), as the DB tests set one
// up (tests/db/generation-fixtures.ts): one photo, a dish name and two sizes, so the creation
// dialog has its photo picker, a text field and the size choice. Fixed ids, so a rerun on the
// same stack reuses them.
// Two more make a series (migration 1082), so the series card and its panel are scanned too.
export const SCAN_TEMPLATES = ['a11y-scan-1', 'a11y-scan-2'] as const
export const SCAN_SERIES_TEMPLATES = ['a11y-scan-3', 'a11y-scan-4'] as const
export const SCAN_TEMPLATE_NAME = 'Accessibility scan'
export const SCAN_SERIES_NAME = 'Accessibility series'

export async function seedTemplates(dbUrl: string) {
  const db = new Client({ connectionString: dbUrl })
  await db.connect()
  try {
    const fields = {
      images: { min: 1, max: 1 },
      copy: [{ key: 'dish', label: 'Dish', required: false, maxLength: 60 }],
      aspectRatios: ['4:5', '1:1'],
    }
    const all = [...SCAN_TEMPLATES, ...SCAN_SERIES_TEMPLATES]
    for (const [index, id] of all.entries()) {
      await db.query(
        `insert into public.templates (id, name, category, fields, quality, credits_cost, is_active, visible_in, sort_order)
         values ($1, $2, 'pets', $3, 'medium', $4, false, array['web'], $5)
         on conflict (id) do nothing`,
        [id, `${SCAN_TEMPLATE_NAME} ${index + 1}`, JSON.stringify(fields), JSON.stringify({ '1k': 1, '2k': 2, '4k': 3 }), -100 + index],
      )
      await db.query('insert into public.template_prompts (template_id, body) values ($1, $2) on conflict do nothing', [id, 'Studio shot of {{dish}}, keep the plate unchanged'])
    }
    const series = await db.query<{ id: string }>(
      `insert into public.template_series (slug, name_en, name_zh, category_key, sort_order, is_active)
       values ('a11y-scan', $1, $1, 'pets', -100, true)
       on conflict (slug) do update set is_active = true
       returning id`,
      [SCAN_SERIES_NAME],
    )
    await db.query('update public.templates set series_id = $1, series_sort_order = array_position($2::text[], id) where id = any($2)', [series.rows[0]!.id, SCAN_SERIES_TEMPLATES])
    await db.query('insert into public.template_sale_approvals (template_id, enabled) select unnest($1::text[]), true on conflict (template_id) do update set enabled = true', [all])
    await db.query('update public.templates set is_active = true where id = any($1)', [all])
  } finally {
    await db.end()
  }
}

export type ScanUser = { id: string; email: string; link(next: string): Promise<string>; remove(): Promise<void> }

// A confirmed account with no password. Each browser context signs in with its own one-time link;
// the first sign-in grants the signup credits through the real path.
// `prefix` names the address: the admin scan uses a long one, as real addresses can be, so a
// dialog header that cannot wrap it shows up as a phone-width overflow.
export async function scanUser(stack: LocalStack, prefix = 'a11y'): Promise<ScanUser> {
  const admin = createClient(stack.apiUrl, stack.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: withDbTiers() } })
  const email = `${prefix}-${randomUUID().slice(0, 8)}@example.com`
  const created = await admin.auth.admin.createUser({ email, email_confirm: true })
  if (created.error) throw new Error(`createUser: ${created.error.message}`)
  const id = created.data.user.id
  return {
    id,
    email,
    async link(next) {
      const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
      if (error) throw new Error(`generateLink: ${error.message}`)
      return buildLoginUrl(stack.origin, data.properties.hashed_token, next)
    },
    async remove() {
      await admin.auth.admin.deleteUser(id).catch(() => undefined)
    },
  }
}

// The admin scan's account is an admin (role set directly on the local stack, as nothing in the app
// grants it).
export async function makeAdmin(dbUrl: string, userId: string) {
  const db = new Client({ connectionString: dbUrl })
  await db.connect()
  try {
    await db.query("update public.profiles set role = 'admin' where id = $1", [userId])
  } finally {
    await db.end()
  }
}

// What a scenario can do: go to a page, scan what is on screen, and open a dialog from a control
// with the keyboard, scan it, close it with Escape and check focus came back (WCAG 2.4.3).
export type ScanKit = {
  page: Page
  visit(path: string): Promise<void>
  scan(label: string): Promise<void>
  dialog(label: string, opener: Locator, inside?: (dialog: Locator) => Promise<void>): Promise<void>
}

const modal = (page: Page) => page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').last()

export async function openWithKeyboard(page: Page, opener: Locator) {
  await opener.scrollIntoViewIfNeeded()
  await opener.focus()
  await page.keyboard.press('Enter')
  await modal(page).waitFor()
}

// Each scenario scans what it opens; together they cover Create (catalogue, creation dialog with its
// size choice, the paywall over it and the payment method sheet), Photos, Account (every sheet it
// opens, Help & feedback after an empty submit) and pricing signed in. The wishlist is not here: its
// wall reads R2, which this stack has no stand-in for (it answers with its error page).
export const SCENARIOS: { name: string; run(kit: ScanKit): Promise<void> }[] = [
  {
    name: 'create',
    async run({ page, visit, scan, dialog }) {
      await visit('/generate')
      await scan('/generate')
      const card = page.locator('button[aria-haspopup="dialog"]').filter({ hasText: SCAN_TEMPLATE_NAME }).first()
      await dialog('/generate creation dialog', card, async (sheet) => {
        // The size choice, then Generate with no photo: the form says what is missing.
        const size = sheet.getByRole('radio').first()
        await size.focus()
        await page.keyboard.press('ArrowRight')
        await scan('/generate creation dialog, size picked')
        // With credits and no photo yet, the primary is a disabled label saying what is missing
        // ("Add your photo to start"); without credits it is Get credits, which opens the paywall.
        const submit = sheet.locator('button:enabled').filter({ hasText: /Generate|Get credits/ })
        if (await submit.count()) {
          await submit.last().focus()
          await page.keyboard.press('Enter')
          await page.waitForTimeout(500)
          await scan('/generate creation dialog, empty submit')
        } else {
          await sheet.locator('button:disabled').filter({ hasText: /Add your photo/ }).first().waitFor()
          await scan('/generate creation dialog, waiting for a photo')
        }
      })
      // A series opens the series panel (its members and the chosen one's form) from its "See all"
      // on wide screens; phones list the members' own cards instead, which open the creation dialog.
      const series = page.locator('button[aria-haspopup="dialog"]:visible').filter({ hasText: SCAN_SERIES_NAME })
      if (await series.count()) await dialog('/generate series dialog', series.first())
      else await dialog('/generate series member dialog', page.locator(`button[data-card="${SCAN_SERIES_TEMPLATES[0]}"]:visible`))
    },
  },
  {
    name: 'photos',
    async run({ visit, scan }) {
      await visit('/photos')
      await scan('/photos')
    },
  },
  {
    name: 'account',
    async run({ page, visit, scan, dialog }) {
      await visit('/account')
      await scan('/account')
      // Every sheet the page opens from a row (Language, Purchases, Support, Graylum, Delete
      // account) and the two ways to buy.
      const rows = page.locator('main button[aria-haspopup="dialog"]')
      const names = (await rows.allInnerTexts()).map((text) => text.split('\n')[0]?.trim()).filter(Boolean)
      for (const name of names) {
        if (/^Support/.test(name)) continue
        await dialog(`/account ${name}`, rows.filter({ hasText: name }).first())
      }
      await dialog('/account Buy credits (paywall)', page.locator('main button').filter({ hasText: 'Buy credits' }).first(), async (sheet) => {
        // Up to the payment method choice; Go to checkout would leave for Waffo or Stripe.
        const go = sheet.getByRole('button', { name: /Continue to payment/ })
        await go.focus()
        await page.keyboard.press('Enter')
        const picker = page.locator('[role="dialog"]').nth(1)
        await picker.waitFor()
        await scan('/account payment method sheet')
        await page.keyboard.press('Escape')
        // The trigger is visible behind the picker throughout. Its late close handler can steal
        // focus back from Buy credits if the outer drawer starts closing before it has finished.
        await picker.waitFor({ state: 'detached' })
        await page.waitForFunction((button) => button === document.activeElement, await go.elementHandle(), { timeout: 2000 })
      })
    },
  },
  {
    name: 'help',
    async run({ page, visit, scan, dialog }) {
      await visit('/account')
      await dialog('/account Help & feedback', page.locator('main button[aria-haspopup="dialog"]').filter({ hasText: 'Support' }).first(), async (sheet) => {
        // Send with nothing filled in: each field says what is missing and focus goes to the first.
        const send = sheet.locator('button[type="submit"]')
        await send.focus()
        await page.keyboard.press('Enter')
        await page.waitForTimeout(500)
        await scan('/account Help & feedback, empty submit')
        const group = sheet.getByRole('radiogroup')
        if ((await group.getAttribute('aria-invalid')) !== 'true') throw new Error('an empty ticket did not mark the type as missing')
        if (!(await sheet.getByRole('radio').first().evaluate((radio) => radio === document.activeElement))) throw new Error('an empty ticket did not move focus to the type')
        // A type, then Send with nothing written: the message is next.
        await page.keyboard.press('Space')
        await send.focus()
        await page.keyboard.press('Enter')
        await page.waitForTimeout(300)
        if ((await sheet.locator('textarea[name="body"]').getAttribute('aria-invalid')) !== 'true') throw new Error('a ticket without a message did not mark it as missing')
        await scan('/account Help & feedback, no message')
      })
    },
  },
  {
    name: 'pricing',
    async run({ page, visit, scan, dialog }) {
      await visit('/pricing')
      await scan('/pricing (signed in)')
      const buy = page.locator('main button').filter({ hasText: /Get |Choose|Buy|Subscribe|Start/ }).first()
      await dialog('/pricing payment method sheet', buy)
    },
  },
]

// The admin's user detail dialog (Owner 2026-12-16, PR 1137 validation found it 409px wide at 375):
// its header with a long address, and the 其他 tab with 「注册来源」. Opened by its address, as the
// list's row link would; the phone-width overflow check runs on every scan.
export const ADMIN_SCENARIOS = (selfId: string): { name: string; run(kit: ScanKit): Promise<void> }[] => [
  {
    name: 'admin user detail',
    async run({ page, visit, scan }) {
      await visit(`/admin/users?user=${selfId}&utab=other`)
      await page.locator('[role="dialog"]:visible').filter({ hasText: '注册来源' }).waitFor()
      await scan('/admin/users user detail, 其他')
    },
  },
]
