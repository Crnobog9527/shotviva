import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'
import { cache, Suspense } from 'react'
import { useTranslations } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { getSessionUser } from '@/core/auth'
import { localized } from '@/core/i18n/server'
import { Link } from '@/core/i18n/ui'
// Straight from the file: the org ui index carries client panels that public /partners pages must not reach.
import { EnterpriseFrame, EnterpriseHeader } from '@/core/org/ui/enterprise-frame'
import { cn } from '@/core/ui/cn'
import { isAffiliateEnabled } from '../feature'
import { dashboardViews, searchSchema, type Account, type SearchParams, type View } from './models'
import { viewHref } from './format'
import { readPromoMonth } from './promo-month'
import { isOrgMember, readAccount, readFees, readOrgName, readSettings, readSummary } from './repository'
import { Dashboard } from './screen'

// The enterprise affiliate dashboard (ARCHITECTURE §6.5, card E4): the org owner's partner
// account, run by the same views as the personal program (commissions, referrals, statements,
// payout details). It is 「企业联盟」, the first section of the owner's enterprise area, inside the
// same frame as the workspace and the purchasing page (Owner 2026-11-22). Members have no
// commissions to see (their card on /account shows their own customers); anyone else is sent to
// the program page.
export async function EnterpriseScreen({ search }: { search: Promise<SearchParams> }) {
  const [{ user, account, orgId }, raw] = await Promise.all([orgAccount(), search])
  const query = { ...searchSchema.parse(raw), base: '/partners/enterprise' as const }
  // The overview's own reads start now, beside the frame, instead of one after another once the
  // frame and the terms check have rendered: from sfo1 each read is a round trip to the database.
  if (query.view === 'overview') prefetch(readSummary(user.id), readFees(user.id), readPromoMonth(orgId))
  return (
    <EnterpriseFrame current="affiliate" affiliate headless subnav={<DashboardNav view={query.view} account={account} />}>
      <div className="af-embed af-dash-body">
        <Dashboard user={user.id} account={account} query={query} />
      </div>
    </EnterpriseFrame>
  )
}

// The area's header, outside the screen's Suspense so it is part of the prerendered shell: the
// back link and the intro line paint with the first bytes instead of after the session and the
// database reads (real-user LCP here was that intro line, 7.0 s p75 in mainland China). Only the
// org's name streams in, into a line kept one line tall meanwhile. Same spacing as inside the
// frame's grid: mt-4 / lg:mt-8 here and on the grid below equal its gap-4 / lg:gap-y-8.
export function EnterpriseScreenHeader() {
  const t = useTranslations('app.org.area')
  return (
    <EnterpriseHeader
      className="mx-(--gutter) mt-4 lg:mt-8"
      intro={t('affiliateIntro')}
      orgName={
        <Suspense fallback={'\u00a0'}>
          <OrgName />
        </Suspense>
      }
    />
  )
}

async function OrgName() {
  const { orgId } = await orgAccount()
  return (await readOrgName(orgId)) ?? ''
}

// The signed-in org account, or the way out for everyone else (404 while the program is off).
// Once per request: the header's name and the screen both ask.
const orgAccount = cache(async () => {
  const user = await openProgramSession()
  const account = user?.verified ? await readAccount(user.id) : null
  if (!user?.verified || !account?.org_id) redirect(await localized(await elsewhere(user?.verified ? user.id : null)))
  return { user, account, orgId: account.org_id }
})

// The switch, the session and the program settings (every view's terms check) at once. A closed
// program still answers 404 before anything else, even when the session check failed.
async function openProgramSession() {
  await connection()
  prefetch(readSettings())
  const [enabled, session] = await Promise.all([isAffiliateEnabled(), settle(getSessionUser())])
  if (!enabled) notFound()
  if ('error' in session) throw session.error
  return session.value
}

// Started reads the render awaits later (React cache keeps the promise). A read nobody ends up
// awaiting, because the visitor is sent elsewhere, must not surface as an unhandled rejection.
function prefetch(...reads: Promise<unknown>[]) {
  for (const read of reads) read.catch(() => undefined)
}

async function settle<T>(promise: Promise<T>): Promise<{ value: T } | { error: unknown }> {
  return promise.then((value) => ({ value }), (error: unknown) => ({ error }))
}

// Where someone who is not an org account belongs: their card on /account for an org member, the program page for anyone else.
async function elsewhere(user: string | null) {
  return user && (await isOrgMember(user)) ? '/account' : '/partners/join'
}

// The dashboard's own views: a chip rail under the sections on a phone, a list under 「企业联盟」
// in the side column from lg up. The referral code sits with the link on the overview.
async function DashboardNav({ view, account }: { view: View; account: Account }) {
  const t = await getTranslations('affiliate')
  const views = dashboardViews.filter((v) => v !== 'team' || account.team_enabled)
  return (
    <div className="space-y-3">
      <nav aria-label={t('dashboardTitle')} className="no-scrollbar -mx-(--gutter) overflow-x-auto px-(--gutter) lg:mx-0 lg:overflow-visible lg:px-0">
        <ul className="flex gap-2 lg:flex-col lg:gap-0.5">
          {views.map((v) => (
            <li key={v} className="shrink-0">
              <Link
                href={viewHref({ view: v, base: '/partners/enterprise' })}
                aria-current={view === v ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-10 items-center rounded-full px-4 text-label font-medium whitespace-nowrap transition-[color,background-color,scale] active:scale-[0.975]',
                  'lg:flex lg:min-h-10 lg:rounded-inner lg:px-3.5 lg:pl-7',
                  view === v
                    ? 'bg-foreground text-background lg:bg-wash lg:text-foreground'
                    : 'bg-wash text-bone-dim shadow-[inset_0_0_0_1px_var(--border)] hover:text-foreground lg:bg-transparent lg:shadow-none lg:hover:bg-wash',
                )}
              >
                {t('nav.' + v)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
