import { describe, expect, it } from 'vitest'

import { attemptLine, parseAttempts, reasonLabel } from './attempts'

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

  it('ignores missing or malformed values', () => {
    expect(parseAttempts(null)).toBeNull()
    expect(parseAttempts([])).toBeNull()
    expect(parseAttempts([{ n: 1, reason: 'made_up' }])).toBeNull()
    expect(parseAttempts([{ n: 1, reason: 'ok' }])).toEqual([{ n: 1, reason: 'ok' }])
  })
})
