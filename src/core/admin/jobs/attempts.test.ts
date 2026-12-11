import { describe, expect, it } from 'vitest'

import { attemptLine, parseAttempts, reasonLabel } from './attempts'
import { jobRowSchema, toJob } from './job-row'

describe('出图尝试 in the job drawer', () => {
  it('says the reason in plain words, with the network code', () => {
    expect(reasonLabel({ reason: 'truncated_body', network: 'UND_ERR_SOCKET' })).toBe('图已生成但回传中途断开（响应被截断）（UND_ERR_SOCKET）')
    expect(reasonLabel({ reason: 'deadline_no_headers' })).toBe('等到时限模型还没开始回传')
  })

  it('lists one line per attempt', () => {
    expect(attemptLine({ n: 1, reason: 'truncated_body', network: 'UND_ERR_SOCKET', status: 200, headers_ms: 92_100, body_ms: 140_300,
      bytes: 3_250_000, content_length: 8_600_000, billed: true, request_id: 'req-1' }))
      .toBe('第 1 次 · 图已生成但回传中途断开（响应被截断）（UND_ERR_SOCKET） · HTTP 200 · 首包 92.1s · 结束 140.3s · 收到 3.1MB / 8.2MB · 模型已计费 · 请求号 req-1')
  })

  it('shows the generation and the download as separate times for Seedream by link', () => {
    expect(attemptLine({ n: 1, reason: 'ok', status: 200, headers_ms: 64_000, body_ms: 65_400, billed: true,
      download_tries: 1, download_bytes: 6_500_000, download_ms: 3_500 }))
      .toBe('第 1 次 · 成功 · HTTP 200 · 首包 64.0s · 生成 65.4s · 下载 3.5s（1 次，6.2MB） · 模型已计费')
  })

  it('ignores missing or malformed values', () => {
    expect(parseAttempts(null)).toBeNull()
    expect(parseAttempts([])).toBeNull()
    expect(parseAttempts([{ n: 1, reason: 'made_up' }])).toBeNull()
    expect(parseAttempts([{ n: 1, reason: 'ok' }])).toEqual([{ n: 1, reason: 'ok' }])
  })
})

describe('a job held for Ark log recovery (2072)', () => {
  const base = {
    id: '00000000-0000-4000-8000-000000000001', created_at: '2026-12-09T12:00:00Z', finished_at: null, user_id: '00000000-0000-4000-8000-000000000002',
    template_id: 't', status: 'running' as const, source: 'web' as const, provider: null, credit_pool: 'paid' as const, credits_cost: 90, error_code: null,
    org_id: null, resolution: '2k', cost_usd: null, provider_usage: null, provider_attempts: [], compensation: null,
    recovery_until: '2026-12-09T12:08:00Z',
  }
  const lines = (over: Partial<typeof base> | Record<string, unknown>) => toJob(jobRowSchema.parse({ ...base, ...over })).attemptLines

  it('says it is waiting, recovered or refunded', () => {
    expect(lines({})).toEqual(['等待补图（至北京时间 20:08，未找到则退款）'])
    expect(lines({ status: 'succeeded' })).toEqual(['已从火山调用日志补回图片（按日志计费）'])
    expect(lines({ status: 'failed' })).toEqual(['补图未找到，已退款'])
    expect(lines({ recovery_until: null })).toEqual([])
  })
})
