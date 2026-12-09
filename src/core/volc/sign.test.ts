import { describe, expect, it } from 'vitest'

import { canonicalQuery, signVolcRequest } from './sign'

describe('Volcano Engine request signature', () => {
  it('matches an independent HMAC-SHA256 computation of the documented algorithm', () => {
    const headers = signVolcRequest({
      method: 'POST', host: 'open.volcengineapi.com', path: '/', query: { Version: '2024-01-01', Action: 'GetInferenceUsage' },
      body: '{"a":1}', region: 'cn-beijing', service: 'ark', headers: { 'Content-Type': 'application/json' }, now: new Date('2026-12-09T01:02:03.456Z'),
    }, { accessKeyId: 'AKTEST', secretAccessKey: 'SKTEST' })
    expect(headers['x-date']).toBe('20261209T010203Z')
    expect(headers.Authorization).toBe('HMAC-SHA256 Credential=AKTEST/20261209/cn-beijing/ark/request, '
      + 'SignedHeaders=content-type;host;x-content-sha256;x-date, Signature=b0300c5c6241bb86a5a8c1855bde0300f3300d03bdb7f4083e78cf0152f15a26')
    expect(JSON.stringify(headers)).not.toContain('SKTEST')
  })

  it('sorts and RFC 3986-encodes the query', () => {
    expect(canonicalQuery({ b: 'x y', a: "it's" })).toBe('a=it%27s&b=x%20y')
  })
})
