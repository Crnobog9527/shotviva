import 'server-only'
import { createHash, createHmac } from 'node:crypto'

// Volcano Engine's OpenAPI request signature (HMAC-SHA256; official 签名机制, docs 6662/1288486
// and 6470/112168 for TLS). The secret key never leaves this function and is never logged.

export type VolcCredentials = { accessKeyId: string; secretAccessKey: string }
export type VolcSignInput = {
  method: 'GET' | 'POST'
  host: string
  path: string
  query?: Record<string, string>
  body: string
  region: string
  service: string
  headers?: Record<string, string>
  now: Date
}

const sha256 = (data: string) => createHash('sha256').update(data, 'utf8').digest('hex')
const hmac = (key: Buffer | string, data: string) => createHmac('sha256', key).update(data, 'utf8').digest()
const rfc3986 = (value: string) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

export function canonicalQuery(query: Record<string, string> = {}): string {
  return Object.keys(query).sort().map((key) => `${rfc3986(key)}=${rfc3986(query[key]!)}`).join('&')
}

// The headers to send: the caller's own plus host, x-date, x-content-sha256 and Authorization.
export function signVolcRequest(input: VolcSignInput, credentials: VolcCredentials): Record<string, string> {
  const xDate = input.now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const day = xDate.slice(0, 8)
  const payloadHash = sha256(input.body)
  const headers: Record<string, string> = {
    ...Object.fromEntries(Object.entries(input.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value.trim()])),
    host: input.host,
    'x-date': xDate,
    'x-content-sha256': payloadHash,
  }
  const names = Object.keys(headers).sort()
  const canonical = [
    input.method, input.path || '/', canonicalQuery(input.query),
    names.map((name) => `${name}:${headers[name]}\n`).join(''),
    names.join(';'), payloadHash,
  ].join('\n')
  const scope = `${day}/${input.region}/${input.service}/request`
  const stringToSign = ['HMAC-SHA256', xDate, scope, sha256(canonical)].join('\n')
  const key = ['request'].reduce(
    (k, part) => hmac(k, part),
    hmac(hmac(hmac(credentials.secretAccessKey, day), input.region), input.service),
  )
  const signature = createHmac('sha256', key).update(stringToSign, 'utf8').digest('hex')
  // fetch sets Host itself from the URL (the same value that was signed).
  const sent = Object.fromEntries(Object.entries(headers).filter(([name]) => name !== 'host'))
  return {
    ...sent,
    Authorization: `HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`,
  }
}
