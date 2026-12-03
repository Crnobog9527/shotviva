// 操作记录 on the org detail (DESIGN §7.1 §3: the last tab of every object). The rows are the
// 操作记录 page's own read, narrowed to this org by its enterprise number (SV-XXXXXX), which that
// page resolves to the org's id, the target every org function audits under. Client-safe.

type SearchParams = Record<string, string | string[] | undefined>

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

/** What the shared audit filter parser reads: this org, and only the paging from the address. */
export function orgAuditParams(refCode: string, params: SearchParams): SearchParams {
  return { q: refCode, page: first(params.page), size: first(params.size) }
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
  hint: '后台对这家企业做过的操作：谁、什么时候、做了什么。只含记在企业名下的操作（企业设置、积分池、成员、渠道商、发放单等）；联盟账号上的佣金和结算操作在联盟会员详情的「操作日志」里。',
  open: '在操作记录页查看、筛选',
  empty: '还没有记在这家企业名下的后台操作。',
} as const
