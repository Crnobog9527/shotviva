import { storedAttempts, type AttemptReason, type StoredAttempt } from '@/core/jobs/provider-attempt'

// generation_jobs.provider_attempts as the 出图记录 drawer shows it: the last attempt's reason in
// plain Chinese, and one line per attempt with the numbers a support reply or a vendor ticket needs.

export const REASON_LABELS: Record<AttemptReason, string> = {
  ok: '成功',
  truncated_body: '图已生成但回传中途断开（响应被截断）',
  empty_body: '对方回了成功但内容为空',
  non_json: '对方回了成功但内容不是正常结果（可能是网关页面）',
  empty_data: '对方回了成功但没有图',
  gateway_timeout: '网关或模型超时',
  rate_limited: '模型限流（每分钟张数超限）',
  content_rejected: '模型审核拒绝了这张图或文字',
  http_4xx: '请求被拒（4xx，参数、密钥或账户问题）',
  http_5xx: '模型或中转出错（5xx）',
  provider_error: '模型返回了错误码',
  unusable_image: '收到的图无法解码',
  download_failed: '图已生成但下载失败',
  deadline_no_headers: '等到时限模型还没开始回传',
  deadline_in_body: '等到时限图还没传完',
  deadline: '超过时限',
  network: '网络连接失败',
}

export function parseAttempts(value: unknown): StoredAttempt[] | null {
  const parsed = storedAttempts.safeParse(value)
  return parsed.success && parsed.data.length ? parsed.data : null
}

const seconds = (ms: number | undefined) => (ms === undefined ? '—' : `${(ms / 1000).toFixed(1)}s`)

function bytes(n: number | undefined) {
  if (n === undefined) return '—'
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : n >= 1024 ? `${Math.round(n / 1024)}KB` : `${n}B`
}

// 「图已生成但回传中途断开（ECONNRESET）」: the label, with the network code when there is one.
export function reasonLabel(attempt: Pick<StoredAttempt, 'reason' | 'network'>): string {
  const label = REASON_LABELS[attempt.reason]
  return attempt.network ? `${label}（${attempt.network}）` : label
}

// 「第 1 次 · HTTP 200 · 首包 92.1s · 传完 140.3s · 收到 3.1MB / 8.2MB · 已计费 · 请求号 …」
function transferParts(attempt: StoredAttempt): string[] {
  const parts: string[] = []
  if (attempt.status !== undefined) parts.push(`HTTP ${attempt.status}`)
  if (attempt.headers_ms !== undefined) parts.push(`首包 ${seconds(attempt.headers_ms)}`)
  // With a download (Seedream by link) Ark's answer ending is the end of the generation.
  if (attempt.body_ms !== undefined) parts.push(`${attempt.download_tries ? '生成' : '结束'} ${seconds(attempt.body_ms)}`)
  if (attempt.bytes !== undefined || attempt.content_length !== undefined) {
    parts.push(`收到 ${bytes(attempt.bytes)}${attempt.content_length !== undefined ? ` / ${bytes(attempt.content_length)}` : ''}`)
  }
  return parts
}

export function attemptLine(attempt: StoredAttempt): string {
  const parts = [`第 ${attempt.n} 次`, reasonLabel(attempt), ...transferParts(attempt)]
  if (attempt.download_tries) parts.push(`下载 ${seconds(attempt.download_ms)}（${attempt.download_tries} 次，${bytes(attempt.download_bytes)}）`)
  if (attempt.error_code) parts.push(`错误码 ${attempt.error_code}`)
  if (attempt.billed) parts.push('模型已计费')
  else if (attempt.maybe_billed) parts.push('可能已计费（以火山调用记录为准）')
  if (attempt.request_id) parts.push(`请求号 ${attempt.request_id}`)
  if (attempt.client_request_id) parts.push(`我方请求号 ${attempt.client_request_id}`)
  return parts.join(' · ')
}
