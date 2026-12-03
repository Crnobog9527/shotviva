// 操作记录 on the org detail (DESIGN §7.1 §3: the last tab of every object). Rows are matched by
// the org's id, never by a search: every org function audits under target_id = the org, and the
// channel partner grant sheet and top-up actions audit under the sheet's id with the org only in
// the JSON reason ("org_id"), so those are matched by action and that id. Client-safe.

type SearchParams = Record<string, string | string[] | undefined>

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Audit actions whose target is a grant sheet or top-up of an org, with org_id in the reason. */
export const ORG_PROMO_ACTIONS = ['partner_promo_confirm', 'partner_promo_reject', 'partner_promo_void', 'partner_promo_topup'] as const

/** The PostgREST `or` filter for this org's rows. Throws on anything but a uuid (never free text). */
export function orgAuditClause(orgId: string): string {
  if (!UUID.test(orgId)) throw new Error('orgAuditClause: org id must be a uuid')
  return `target_id.eq.${orgId},and(action.in.(${ORG_PROMO_ACTIONS.join(',')}),reason.ilike.*${orgId}*)`
}

/** What the shared audit filter parser reads here: only the paging from the address. */
export function orgAuditParams(params: SearchParams): SearchParams {
  return { page: first(params.page), size: first(params.size) }
}

/** The 操作记录 page filtered to this org, for 「在操作记录页查看、筛选」. */
export function orgAuditPageHref(refCode: string): string {
  return `/admin/audit?${new URLSearchParams({ q: refCode })}`
}

/** The pager's base query on the org page: stay on this tab; page and size are added by the pager. */
export function orgAuditListQuery(page: number, size: number, defaultSize: number): Record<string, string | undefined> {
  return { tab: 'audit', page: page > 1 ? String(page) : undefined, size: size !== defaultSize ? String(size) : undefined }
}

export const ORG_AUDIT_COPY = {
  title: '操作记录',
  hint: '后台对这家企业做过的操作：谁、什么时候、做了什么。含企业设置、积分池、成员，以及渠道商推广发放单的确认、驳回、作废和追加；联盟账号上的佣金和结算操作在联盟会员详情的「操作日志」里。',
  open: '在操作记录页查看、筛选',
  empty: '还没有记在这家企业名下的后台操作。',
} as const
