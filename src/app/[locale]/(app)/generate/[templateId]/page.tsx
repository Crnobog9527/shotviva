import { orgBalance } from '@/core/billing/pools'
import { notFound, redirect } from 'next/navigation'
import { idleSeatBalance, readBatchBalance, readPoolChoiceOffer } from '@/core/org'
import { useTranslations } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import { Suspense, type ReactNode } from 'react'

import { AppPage, BalanceChip, FlowNav } from '@/core/app-shell'
import { createAdminSupabase, createServerSupabase, requireUser } from '@/core/auth'
import { batchLimitsOf, effectiveLimits, readBalance } from '@/core/billing'
import { localizePath } from '@/core/i18n'
import { ROUTE_MESSAGES } from '../../../client-message-keys'
import { ClientMessages, currentLocale } from '@/core/i18n/server'
import { listRunningJobIds } from '@/core/jobs'
import { findOffSaleTemplate, findWebTemplate, loadEditOffer } from '@/core/templates'
import { r2Store } from '@/core/storage'
import { ImageWorkspace, loadAgain, loadReuse, posterHref, TemplateUnavailable, toCatalogueTemplate, WorkspaceHead, WorkspacePending } from '@/modules/image'
import { site } from '@/site/site.config'

import { createWorkShareAction } from '../../photos/share-actions'

function Nav({ title, aside }: { title: string; aside?: ReactNode }) {
  const t = useTranslations('app.workspace')
  return <FlowNav back={{ href: '/generate', label: t('back') }} title={title} aside={aside} />
}

// Not in the live catalogue: a published template held back from sale says so (with its
// category); a missing, deleted or unpublished one is a 404.
async function Unavailable({ templateId }: { templateId: string }) {
  const offSale = await findOffSaleTemplate(createAdminSupabase(), templateId)
  if (!offSale) notFound()
  return (
    <>
      <Nav title="" />
      <TemplateUnavailable categoryPath={offSale.categoryPath} />
    </>
  )
}

type RouteProps = { params: Promise<{ templateId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

// The workspace, a flow page: no tab bar, back to Create, one fixed primary (DESIGN §8.2).
// ?again=<jobId> is Make again from a finished work (T40): its settings and kept photos.
// ?reuse=<jobId> is 一键复用 from a public gallery work (T108): its settings, no photo.
// ?again=<jobId>&clean=1 is 「去水印：用付费积分重新生成」: Make again, paid credits only.
async function Workspace({ params, searchParams }: RouteProps) {
  const [{ templateId }, query] = await Promise.all([params, searchParams])
  const user = await requireUser(`/generate/${templateId}`)
  const supabase = await createServerSupabase()
  // The cached catalogue, members included; a template the cache has not seen yet is read live.
  const locale = await currentLocale()
  const found = await findWebTemplate(supabase, locale, templateId)
  if (!found) return <Unavailable templateId={templateId} />
  const template = toCatalogueTemplate(found)
  // A poster template is made in its editor dialog on Create (ARCHITECTURE §5.3), never here.
  const posterPath = posterHref(template)
  if (posterPath) redirect(localizePath(posterPath, locale))
  const againId = typeof query.again === 'string' ? query.again : undefined
  const reuseId = !againId && typeof query.reuse === 'string' ? query.reuse : undefined
  const admin = createAdminSupabase()
  const [{ balance, batchBalance }, limits, runningIds, again, reuse, editOffer, poolChoice] = await Promise.all([
    // A seat of an org whose workspace is off: per kind, the org's share or the member's own (2034).
    // Several photos are a batch (2051): never personal free credits, an org member's org shares.
    readBalance(supabase, user.id).then(async (own) => {
      const [idle, batch] = await Promise.all([idleSeatBalance(admin, user.id, own), readBatchBalance(admin, user.id, own)])
      return { balance: idle, batchBalance: batch.balance }
    }),
    // effective_limits() (tier, an unbanned admin as Max, plus the org lift) is service-role only; the user's own id comes from the session.
    effectiveLimits(admin, user.id),
    listRunningJobIds(admin, user.id, new Date()),
    loadAgain({ db: admin, store: r2Store }, { userId: user.id, jobId: againId, template }),
    loadReuse(site, { jobId: reuseId, template }),
    // "Edit this photo" on the done view only when editing is on (T30).
    loadEditOffer(supabase),
    // 出图时让员工自选 (§6.5): only for a member holding both kinds of org credits.
    readPoolChoiceOffer(admin, user.id),
  ])
  const t = await getTranslations('app.result')
  return (
    <>
      <Nav title={template.name} aside={<BalanceChip balance={poolChoice ? orgBalance(poolChoice) : balance} />} />
      <WorkspaceHead template={template} />
      <ImageWorkspace
        template={template}
        balance={balance}
        tier={limits.tier}
        batch={batchLimitsOf(limits)}
        concurrency={{ limit: limits.concurrency, runningIds }}
        poolChoice={poolChoice}
        batchBalance={batchBalance}
        again={again && query.clean === '1' ? { ...again, paidOnly: true } : (again ?? reuse)}
        editable={editOffer !== null}
        shareLink={createWorkShareAction}
        shareText={t('shareText', { brand: site.brand.name, url: `https://${site.brand.domain}/?utm_source=share&utm_medium=web_share` })}
      />
    </>
  )
}

export default function WorkspacePage({ params, searchParams }: PageProps<'/[locale]/generate/[templateId]'>) {
  return (
    <ClientMessages keys={ROUTE_MESSAGES.workspace}>
      <AppPage wide>
        {/* While the server reads: a photo this tab has just queued is already developing
            (WorkspacePending reads the route's template id on the client, hence its own boundary:
            the prerendered shell keeps the empty nav row). */}
        <Suspense
          fallback={
            <Suspense fallback={<Nav title="" />}>
              <WorkspacePending />
            </Suspense>
          }
        >
          <Workspace params={params} searchParams={searchParams} />
        </Suspense>
      </AppPage>
    </ClientMessages>
  )
}
