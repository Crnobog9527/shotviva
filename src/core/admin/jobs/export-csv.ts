import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import { formatBeijing } from '../shell/format'
import { JOBS_COPY as COPY } from './copy'
import type { JobFilters } from './filters'
import type { AdminJob } from './job-row'
import { listJobs, resolveUserScope } from './repository'

// 导出 CSV of the filtered set (admin only; it carries costs): the list's own read, walked in pages
// of 500 along the same keyset, at most `max` rows. Excel opens UTF-8 with the BOM.

export const EXPORT_PAGE = 500

const HEADER = ['时间（北京）', '任务 id', '编号', '用户 id', '模板', '状态', '失败原因', '模型', '清晰度', '来源', '池', '积分', '成本 USD', '企业作品', '已补偿积分', '补偿时间', '补偿人', '用户已删除']

const cell = (value: string | number | null | undefined) => {
  const text = value === null || value === undefined ? '' : String(value)
  // Quote everything; a leading = + - @ is neutralised so a spreadsheet never runs it as a formula.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

const line = (job: AdminJob) =>
  [
    formatBeijing(job.createdAt),
    job.id,
    job.ref,
    job.userId,
    job.templateId,
    COPY.status[job.status],
    job.errorCode,
    job.model,
    job.resolution.toUpperCase(),
    COPY.sources[job.source],
    COPY.pools[job.creditPool],
    job.creditsCost,
    job.costUsd,
    job.orgPaid ? '是' : '',
    job.compensation?.credits,
    formatBeijing(job.compensation?.at ?? null),
    job.compensation?.admin ?? (job.compensation ? '未记录' : ''),
    job.deletedByUser ? '是' : '',
  ]
    .map(cell)
    .join(',')

export async function jobsCsv(db: SupabaseClient, filters: JobFilters, max: number): Promise<string> {
  const scope = await resolveUserScope(db, filters.user)
  const lines = [HEADER.map(cell).join(',')]
  let cursor: string | undefined
  while (lines.length - 1 < max) {
    const page = await listJobs(db, { ...filters, cursor }, { scope, size: Math.min(EXPORT_PAGE, max - (lines.length - 1)) })
    lines.push(...page.items.map(line))
    if (!page.nextCursor) break
    cursor = page.nextCursor
  }
  return `﻿${lines.join('\r\n')}\r\n`
}
