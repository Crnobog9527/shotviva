import { describe, expect, it, vi } from 'vitest'

import { arkLogRecords, searchArkLog } from './tls-search'

const ID = 'sv-0123456789ab-2'
const search = { credentials: { accessKeyId: 'AKTEST', secretAccessKey: 'SKTEST' }, topicId: 'topic-1' }
const deps = (fetcher: typeof fetch) => ({ fetch: fetcher, now: () => new Date('2026-12-09T12:00:00Z') })

describe('Ark call log records from TLS', () => {
  it('keeps only records whose own client id is the one asked for, reading flat or nested status', () => {
    const body = { Logs: [
      { 'X-Client-Request-Id': ID, endpoint_id: 'ep-1', model_name: 'doubao-seedream-5-5', 'extra.status.status_code': '200', output: '{"data":[{"url":"https://x"}]}', input: '{"prompt":"secret"}' },
      { 'X-Client-Request-Id': 'sv-0123456789ab-20', output: '{}' },
      { 'X-Client-Request-Id': ID, extra: '{"status":{"status_code":500,"code":"InternalServiceError"}}', output: 'not json' },
    ] }
    const records = arkLogRecords(body, ID)
    expect(records).toEqual([
      { clientId: ID, endpointId: 'ep-1', modelName: 'doubao-seedream-5-5', statusCode: 200, errorCode: null, output: { data: [{ url: 'https://x' }] } },
      { clientId: ID, endpointId: null, modelName: null, statusCode: 500, errorCode: 'InternalServiceError', output: null },
    ])
    // The request's input (prompt, photo) never leaves the parser.
    expect(JSON.stringify(records)).not.toContain('secret')
  })

  it('asks TLS with the client id alone, signed for TLS in cn-beijing', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ Logs: [] }))
    await searchArkLog(search, ID, { from: 1, to: 2 }, deps(fetcher))
    const [url, init] = fetcher.mock.calls[0]!
    expect(url).toBe('https://tls-cn-beijing.volces.com/SearchLogs')
    expect(JSON.parse(String(init!.body))).toEqual({ TopicId: 'topic-1', Query: `"${ID}"`, StartTime: 1, EndTime: 2, Limit: 20, Sort: 'desc' })
    const headers = init!.headers as Record<string, string>
    expect(headers['x-tls-apiversion']).toBe('0.3.0')
    expect(headers.Authorization).toMatch(/^HMAC-SHA256 Credential=AKTEST\/20261209\/cn-beijing\/TLS\/request, SignedHeaders=/)
    expect(JSON.stringify(init)).not.toContain('SKTEST')
  })

  it('stops at the caller’s deadline for the whole look-up', async () => {
    const deadline = new AbortController()
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
      deadline.abort()
      expect(init!.signal!.aborted).toBe(true)
      return Response.json({ Logs: [] })
    })
    await searchArkLog(search, ID, { from: 1, to: 2 }, { ...deps(fetcher), signal: deadline.signal })
  })

  it('refuses anything but a client request id, before calling TLS', async () => {
    const fetcher = vi.fn<typeof fetch>()
    for (const bad of ['*', 'sv-0123456789ab-1" OR "x', 'user@example.com', '']) {
      await expect(searchArkLog(search, bad, { from: 1, to: 2 }, deps(fetcher))).rejects.toThrow('not a client request id')
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('throws on a failed search, with the status only', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response('denied for AKTEST', { status: 403 }))
    await expect(searchArkLog(search, ID, { from: 1, to: 2 }, deps(fetcher))).rejects.toThrow(/^TLS SearchLogs HTTP 403$/)
  })
})
