import { jobsCsv, parseJobFilters } from '@/core/admin'
import { EXPORT_MAX } from '@/core/admin/jobs/jobs-summary'
import { createAdminSupabase, requireAdmin } from '@/core/auth'

// 出图记录 → 导出 CSV: the filtered set as the list reads it, admins only (it carries costs).
export async function GET(request: Request) {
  await requireAdmin()
  const filters = parseJobFilters(Object.fromEntries(new URL(request.url).searchParams))
  const csv = await jobsCsv(createAdminSupabase(), { ...filters, cursor: undefined }, EXPORT_MAX)
  const stamp = new Date().toISOString().slice(0, 10)
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="jobs-${stamp}.csv"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
