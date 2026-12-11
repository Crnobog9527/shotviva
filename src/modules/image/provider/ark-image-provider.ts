import 'server-only'

import { z } from 'zod'

import { AppError } from '@/core/errors'
import { ProviderError, type GenerationProvider, type ProviderInput, type ProviderOutput, type ProviderUsage } from '@/core/jobs'
import { ARK_BASE_URL } from '@/core/providers/types'
import { ARK_MAX_PIXELS, ARK_MIN_PIXELS, ARK_RESOLUTIONS } from '@/core/providers/ark'

import { arkListCost, type ArkPrice } from '@/core/jobs/ark-prices'
import { clientRequestId, closeAtDeadline, type AttemptReason, type ProviderAttempt } from '@/core/jobs/provider-attempt'

import { downloadImage } from './ark-download'
import { pngFromBase64, pngFromBytes } from './image-output'
import { formatSize, outputSize, sourcePhoto, type OutputSize } from './output-size'

// The 'ark_images' adapter (ARCHITECTURE §3.3): Seedream through Volcano Engine Ark's
// POST {base}/images/generations (https://docs.volcengine.com/docs/82379/1541523). One JSON call
// for text-only and photo requests alike: reference images go in `image` as data URIs. The model
// has no quality setting, so the template's quality is not sent. Ark adds a visible "AI 生成"
// watermark unless told not to, so `watermark: false` is always sent.

export type ArkImageConfig = {
  apiKey: string
  model: string
  // Yuan per US dollar for cost_usd (env CNY_PER_USD).
  cnyPerUsd: number
  // The line's admin-entered list price (ai_providers.list_price, 1566); without one jobs have no cost.
  listPrice?: ArkPrice | null
  fetch?: typeof fetch
  baseUrl?: string
  // Waits between image download tries and the idle limit of one try; tests pass small values.
  downloadWaitsMs?: readonly number[]
  downloadIdleMs?: number
}

// Keys template_prompts.model_params may set. Seedream 5.5 accepts transparent output as PNG.
const paramsSchema = z.object({ background: z.enum(['auto', 'opaque', 'transparent']).optional() })

const STEP = 16

// The tier's size for this ratio, raised to Ark's pixel floor when an extreme 'original' ratio
// comes out smaller (the site's sizes are otherwise all inside Ark's range).
export function arkSize(input: Pick<ProviderInput, 'resolution' | 'aspectRatio' | 'photoCount' | 'images'>): OutputSize {
  if (!ARK_RESOLUTIONS.includes(input.resolution)) {
    throw new AppError('MODEL_INPUT_UNSUPPORTED', `ark_images has no ${input.resolution} tier`)
  }
  const size = outputSize(input.resolution, input.aspectRatio, sourcePhoto(input as ProviderInput))
  const pixels = size.width * size.height
  if (pixels >= ARK_MIN_PIXELS) return size
  const scale = Math.sqrt(ARK_MIN_PIXELS / pixels)
  const width = Math.ceil((size.width * scale) / STEP) * STEP
  const height = Math.ceil((size.height * scale) / STEP) * STEP
  if (width * height > ARK_MAX_PIXELS) throw new AppError('MODEL_INPUT_UNSUPPORTED', 'output size outside the model range')
  return { width, height }
}

function dataUri({ bytes, contentType }: ProviderInput['images'][number]) {
  // Ark wants the format in lower case: data:image/<format>;base64,<data>.
  return `data:${contentType.toLowerCase()};base64,${Buffer.from(bytes).toString('base64')}`
}

export type ArkRequest = {
  model: string; prompt: string; image?: string | string[]; size: string
  output_format: 'png'; response_format: 'url'; watermark: false; background?: 'auto' | 'opaque' | 'transparent'
}

export function arkRequest(model: string, input: ProviderInput): ArkRequest {
  const params = paramsSchema.catch({}).parse(input.params)
  const images = input.images.map(dataUri)
  return {
    model,
    prompt: input.prompt,
    ...(images.length === 1 ? { image: images[0] } : images.length > 1 ? { image: images } : {}),
    size: formatSize(arkSize(input)),
    output_format: 'png',
    // A link to the image instead of a multi-MB base64 body (seedream-failures 2026-12-09): the
    // small answer proves the image exists and what it cost, and the image itself is downloaded
    // with retries (ark-download.ts) without generating it again.
    response_format: 'url',
    watermark: false,
    ...(params.background ? { background: params.background } : {}),
  }
}

const count = z.number().int().nonnegative().optional().catch(undefined)
const errorSchema = z.object({ code: z.string().optional() }).nullish().catch({})
export const responseSchema = z.object({
  // A per-image error sits in data[] (Ark: a group request whose image failed moderation).
  data: z.array(z.object({ url: z.string().min(1).optional(), b64_json: z.string().min(1).optional(), size: z.string().optional(), error: errorSchema }).catch({}))
    .nullish().catch(undefined),
  usage: z.object({ generated_images: count, input_images: count }).nullish().catch(undefined),
  error: errorSchema,
})
export type ArkResponse = z.infer<typeof responseSchema>

// Ark's own moderation: input text or image, output image, risk checks. Codes may carry a
// suffix such as InputImageSensitiveContentDetected.PrivacyInformation (a real person's photo).
const REFUSAL = /SensitiveContentDetected|RiskDetection/

function pixelsOf(size: string | undefined, fallback: OutputSize) {
  const match = size ? /^(\d{2,5})x(\d{2,5})$/.exec(size) : null
  return match ? Number(match[1]) * Number(match[2]) : fallback.width * fallback.height
}

function counts(body: ArkResponse, sentImages: number, image: boolean) {
  return {
    generatedImages: body.usage?.generated_images ?? (image ? 1 : 0),
    inputImages: body.usage?.input_images ?? sentImages,
  }
}

// Counts as reported, with the list price in yuan and dollars when the model has one. Ark
// bills only successful images, so a response without one records no price.
export function usageOf(body: ArkResponse, sentImages: number, config: Pick<ArkImageConfig, 'listPrice' | 'cnyPerUsd'>, requested: OutputSize): ProviderUsage | null {
  const image = body.data?.find((entry) => entry.url || entry.b64_json)
  if (!image && !body.usage) return null
  const { generatedImages, inputImages } = counts(body, sentImages, Boolean(image))
  const usage: ProviderUsage = { generated_images: generatedImages, input_images: inputImages }
  if (generatedImages === 0) return usage
  const cost = arkListCost(config.listPrice, { generatedImages, inputImages, pixels: pixelsOf(image?.size, requested) }, config.cnyPerUsd)
  return cost ? { ...usage, ...cost } : usage
}

function failureReason(status: number, limited: boolean, timeout: boolean): AttemptReason {
  if (limited) return 'rate_limited'
  if (timeout) return 'gateway_timeout'
  if (status >= 500) return 'http_5xx'
  return status >= 400 ? 'http_4xx' : 'provider_error'
}

// Status and Ark's error code only: its message can quote the prompt.
function failure(status: number, code: string | undefined, usage: ProviderUsage | null, attempt: ProviderAttempt) {
  const detail = `ark image request failed (HTTP ${status} code=${code ?? '-'})`
  if (code && REFUSAL.test(code)) {
    attempt.reason = 'content_rejected'
    return new ProviderError('content_rejected', detail, { usage })
  }
  const timeout = status === 408 || status === 504
  // Ark answers 429 both for its per-minute limit and for AccountQuotaExceeded; only the first
  // clears by waiting.
  const limited = status === 429 && !(code && /quota|billing|credit|balance/i.test(code))
  attempt.reason = failureReason(status, limited, timeout)
  // A gateway timeout or a 5xx may pass; a 4xx is our request or the account and will not.
  const transient = attempt.reason === 'gateway_timeout' || attempt.reason === 'http_5xx'
  return new ProviderError(limited ? 'rate_limited' : timeout ? 'timeout' : 'failed', detail, { usage, transient })
}

// Which network failure a thrown fetch was (undici puts it on `cause.code`, e.g. ECONNRESET or
// UND_ERR_CONNECT_TIMEOUT): a bare "request failed" told us nothing on 2026-11-14. A code only,
// never the message, which could carry the request.
export function networkCode(error: unknown): string {
  const cause = error instanceof Error ? error.cause : undefined
  const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : undefined
  return typeof code === 'string' && /^[A-Z0-9_]{2,40}$/.test(code) ? code : error instanceof Error ? error.name : 'unknown'
}

// Failures where the connection was never made, so Ark never saw the request and nothing was
// generated or billed: safe to try again. ECONNRESET and socket errors are not here, since the
// request may already have reached Ark. On 2026-11-26 four jobs in four minutes failed with
// UND_ERR_CONNECT_TIMEOUT on the cross-border route; each was refunded, none retried.
// ENETUNREACH/EHOSTUNREACH are left out: Linux also raises them on an established connection whose
// retransmits fail, after the body may have reached Ark.
const CONNECT_FAILURES = new Set(['UND_ERR_CONNECT_TIMEOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'])
// Extra attempts after the first, and the wait before each (ms); all inside the job's deadline.
export const ARK_CONNECT_RETRY_DELAYS = [1_000, 3_000] as const

export function isConnectFailure(code: string): boolean {
  return CONNECT_FAILURES.has(code)
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(done, ms)
    function done() {
      signal.removeEventListener('abort', stop)
      resolve()
    }
    function stop() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', stop, { once: true })
  })
}

function post(config: ArkImageConfig, input: ProviderInput, body: string, clientId?: string): Promise<Response> {
  input.signal.throwIfAborted()
  return (config.fetch ?? fetch)(`${config.baseUrl ?? ARK_BASE_URL}/images/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
      ...(clientId ? { 'X-Client-Request-Id': clientId } : {}),
    },
    body,
    signal: input.signal,
    redirect: 'error',
    cache: 'no-store',
  })
}

function deadline(attempt: ProviderAttempt, usage: ProviderUsage | null = null) {
  Object.assign(attempt, closeAtDeadline(attempt))
  return new ProviderError('timeout', 'ark request aborted at deadline', { usage })
}

// Ark's request id and the relay's (it forwards x-request-id and x-client-request-id), for the
// Volcano Engine console's call records. Ids only: short tokens, nothing from the request.
const ID_HEADERS = ['x-request-id', 'x-client-request-id', 'x-tt-logid']

function noteHeaders(response: Response, attempt: ProviderAttempt) {
  attempt.headers_ms = Date.now() - attempt.started_at
  attempt.status = response.status
  const type = response.headers.get('content-type')
  if (type) attempt.content_type = type.slice(0, 100)
  const length = Number(response.headers.get('content-length') ?? NaN)
  if (Number.isSafeInteger(length) && length >= 0) attempt.content_length = length
  const ids = ID_HEADERS.map((name) => response.headers.get(name)).filter((id): id is string => Boolean(id && /^[\w.:-]{1,80}$/.test(id)))
  if (ids.length) attempt.request_id = [...new Set(ids)].join(',')
}

// The body as text, counting bytes as they arrive (a deadline mid-body then knows how far it got).
// A read that breaks returns the network code instead of throwing: on 2026-12-09 a cut-off body
// was swallowed by response.json().catch() and reported as "no image".
async function readText(response: Response, attempt: ProviderAttempt): Promise<{ text: string } | { broken: string }> {
  attempt.bytes = 0
  const chunks: Uint8Array[] = []
  try {
    if (response.body) {
      const reader = response.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        attempt.bytes += value.byteLength
      }
    }
  } catch (error) {
    return { broken: networkCode(error) }
  } finally {
    attempt.body_ms = Date.now() - attempt.started_at
  }
  const whole = Buffer.concat(chunks)
  // The pieces are copied: let them go before the string doubles the memory again.
  chunks.length = 0
  return { text: whole.toString('utf8') }
}

function cutShort(attempt: ProviderAttempt) {
  return attempt.content_length !== undefined && (attempt.bytes ?? 0) < attempt.content_length
}

function sizeNote(attempt: ProviderAttempt) {
  return `HTTP ${attempt.status}, ${attempt.bytes ?? 0}${attempt.content_length !== undefined ? ` of ${attempt.content_length}` : ''} bytes`
}

// The top-level code; a per-image code in data[] only when no item carries an image (an image
// in the answer is taken whatever happened to the others).
function errorCodeOf(body: ArkResponse): string | undefined {
  if (body.error?.code) return body.error.code
  if (body.data?.some((entry) => entry.url || entry.b64_json)) return undefined
  return body.data?.find((entry) => entry.error?.code)?.error?.code
}

type Parsed = { ok: true; body: ArkResponse } | { ok: false; error: ProviderError }

// JSON.parse noting what it found: undefined for an empty or non-JSON body.
function parseJson(text: string, attempt: ProviderAttempt): unknown {
  if (!text.length) return undefined
  try {
    const raw: unknown = JSON.parse(text)
    attempt.json = true
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) attempt.keys = Object.keys(raw).slice(0, 20).map((key) => key.slice(0, 40))
    return raw
  } catch (error) {
    attempt.json = false
    attempt.parse_error = error instanceof Error ? error.name : 'unknown'
    return undefined
  }
}

// A 2xx whose body is not usable JSON: cut short, empty or something else.
function unreadable(text: string, attempt: ProviderAttempt): ProviderError {
  const reason = cutShort(attempt) ? 'truncated_body' : text.length === 0 ? 'empty_body' : 'non_json'
  attempt.reason = reason
  return new ProviderError('failed', `ark ${reason} (${sizeNote(attempt)})`, { transient: true })
}

// The body parsed, or why not. Every failing branch sets attempt.reason; errors never hold body text.
function parse(response: Response, read: { text: string } | { broken: string }, attempt: ProviderAttempt): Parsed {
  if ('broken' in read) {
    attempt.reason = 'truncated_body'
    attempt.network = read.broken
    return { ok: false, error: new ProviderError('failed', `ark truncated_body (${sizeNote(attempt)}, ${read.broken})`, { transient: true }) }
  }
  const raw = parseJson(read.text, attempt)
  if (raw === undefined && response.ok) return { ok: false, error: unreadable(read.text, attempt) }
  const body: ArkResponse = responseSchema.safeParse(raw).data ?? {}
  attempt.data = body.data?.length
  const code = errorCodeOf(body)
  if (code) attempt.error_code = code.slice(0, 120)
  return { ok: true, body }
}

// The image's bytes: downloaded from its link, or decoded from base64 (an answer in the old form).
async function bytesOf(entry: { url?: string; b64_json?: string }, config: ArkImageConfig, input: ProviderInput, usage: ProviderUsage | null, attempt: ProviderAttempt) {
  if (!entry.url) return { bytes: entry.b64_json!, base64: true }
  try {
    return { bytes: await downloadImage(entry.url, config.fetch ?? fetch, input.signal, attempt, { waits: config.downloadWaitsMs, idleMs: config.downloadIdleMs }), base64: false }
  } catch (error) {
    const failed = error instanceof ProviderError ? error : new ProviderError('failed', 'ark image download failed')
    // The deadline stopped the download: the image was still on its way.
    attempt.reason = failed.kind === 'timeout' ? 'deadline_in_body' : 'download_failed'
    throw new ProviderError(failed.kind, failed.message, { usage, transient: failed.transient })
  }
}

// The PNG from a parsed 2xx answer without an error code.
async function imageOf(body: ArkResponse, config: ArkImageConfig, input: ProviderInput, usage: ProviderUsage | null, attempt: ProviderAttempt): Promise<ProviderOutput> {
  const entry = body.data?.find((item) => item.url || item.b64_json)
  if (!entry) {
    attempt.reason = 'empty_data'
    throw new ProviderError('failed', `ark returned no image (empty_data, data=${attempt.data ?? '-'}, ${sizeNote(attempt)})`, { usage })
  }
  const { bytes, base64 } = await bytesOf(entry, config, input, usage, attempt)
  try {
    const png = base64 ? await pngFromBase64(bytes as string, 'image/png', input) : await pngFromBytes(bytes as Uint8Array, 'image/png', input)
    attempt.reason = 'ok'
    return { bytes: png, contentType: 'image/png', usage }
  } catch {
    attempt.reason = 'unusable_image'
    throw new ProviderError('failed', 'ark returned an unusable image', { usage })
  }
}

async function readOutput(response: Response, input: ProviderInput, config: ArkImageConfig, requested: OutputSize, attempt: ProviderAttempt): Promise<ProviderOutput> {
  noteHeaders(response, attempt)
  const read = await readText(response, attempt)
  if (input.signal.aborted) throw deadline(attempt)
  const parsed = parse(response, read, attempt)
  if (!parsed.ok) throw parsed.error
  // Noted at once so a deadline that wins later keeps the evidence.
  const usage = usageOf(parsed.body, input.images.length, config, requested)
  if (usage) input.noteUsage?.(usage)
  if ((usage?.generated_images ?? 0) > 0) attempt.billed = true
  if (!response.ok || attempt.error_code) throw failure(response.status, attempt.error_code, usage, attempt)
  return imageOf(parsed.body, config, input, usage, attempt)
}

export function createArkImageProvider(config: ArkImageConfig, retryDelays: readonly number[] = ARK_CONNECT_RETRY_DELAYS): GenerationProvider {
  return {
    id: 'ark-image',
    honoursBackground: true,
    async generate(input): Promise<ProviderOutput> {
      const requested = arkSize(input)
      const body = JSON.stringify(arkRequest(config.model, input))
      for (let n = 1; ; n++) {
        const attempt: ProviderAttempt = { n, started_at: Date.now() }
        input.noteAttempt?.(attempt)
        // Read after noteAttempt: settlement numbers attempts across a job's retries.
        const clientId = clientRequestId(input.clientRequestId, attempt.n)
        if (clientId) attempt.client_request_id = clientId
        let response: Response
        try {
          response = await post(config, input, body, clientId)
        } catch (error) {
          if (input.signal.aborted) throw deadline(attempt)
          const code = networkCode(error)
          attempt.reason = 'network'
          attempt.network = code
          const delay = retryDelays[n - 1]
          // Only a connection that never opened is tried again here: Ark never saw that request.
          if (!isConnectFailure(code) || delay === undefined) {
            // A dropped connection may pass; settlement decides whether time is left to try again.
            throw new ProviderError('failed', `ark request failed (${code}${n > 1 ? `, ${n} attempts` : ''})`, { transient: true })
          }
          await wait(delay, input.signal).catch(() => {
            throw new ProviderError('timeout', 'ark request aborted at deadline')
          })
          continue
        }
        return readOutput(response, input, config, requested, attempt)
      }
    },
  }
}
