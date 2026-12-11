import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

import type { ProviderUsage } from '@/core/jobs'
import { currentListPrice, type ArkPrice } from '@/core/jobs/ark-prices'
import type { FoundUsage, LookUp } from '@/core/jobs/held-recovery'
import type { ProviderAttempt } from '@/core/jobs/provider-attempt'
import { findProviderRow } from '@/core/providers/repository'
import { searchArkLog, type ArkLogRecord, type TlsSearch } from '@/core/volc/tls-search'

import { responseSchema, usageOf } from './ark-image-provider'
import { downloadImage } from './ark-download'
import { pngOfShape, type PngShape } from './image-output'
import { outputSize, type OutputSize } from './output-size'

// Seedream recovery D: what Ark's own call log says about calls whose answer never reached us.
// Usage and cost come only from those records (matched by our client request id, which the TLS
// search already checked, and by the job's model or endpoint here), priced like a normal answer
// (usageOf); never from anything the browser sent.

export type RecoveryLine = { model: string; listPrice: ArkPrice | null; cnyPerUsd: number }

export type LoggedCall = { clientId: string; usage: ProviderUsage | null; url: string | null }

// The record is this line's call: its endpoint, its model name, or the model its answer names.
function sameModel(record: ArkLogRecord, model: string, answered: string | undefined) {
  return record.endpointId === model || record.modelName === model || answered === model
}

// Each logged call of the job's model that Ark answered with an image: what it billed and the
// image's link. A refused or failed call (no image) bills nothing and is left out.
// The answer Ark logged for this call, when the call is this line's and Ark answered it.
function answerOf(record: ArkLogRecord, model: string) {
  if (record.statusCode !== null && record.statusCode !== 200) return null
  const parsed = responseSchema.safeParse(record.output)
  if (!parsed.success) return null
  const answered = (record.output as { model?: unknown } | null)?.model
  return sameModel(record, model, typeof answered === 'string' ? answered : undefined) ? parsed.data : null
}

function loggedCall(record: ArkLogRecord, line: RecoveryLine, requested: OutputSize, sentImages: number): LoggedCall | null {
  const answer = answerOf(record, line.model)
  if (!answer) return null
  const url = answer.data?.find((entry) => entry.url)?.url ?? null
  const usage = usageOf(answer, sentImages, line, requested)
  return url || usage?.generated_images ? { clientId: record.clientId, usage, url } : null
}

// sentImages: what the job's call sent, priced as input images when the answer reports no count.
export function billedCalls(records: readonly ArkLogRecord[], line: RecoveryLine, shape: PngShape, sentImages: number): LoggedCall[] {
  const requested = outputSize(shape.resolution, shape.aspectRatio, shape.source)
  return records.map((record) => loggedCall(record, line, requested, sentImages)).filter((call): call is LoggedCall => call !== null)
}

// The first call's image, downloaded from Ark's 24-hour link (allowed hosts only, with the same
// retries as a live answer) and made into the job's PNG. null when none of them can be fetched.
export async function recoveredImage(
  calls: readonly LoggedCall[], shape: PngShape, deps: { fetch: typeof fetch; signal: AbortSignal; waits?: readonly number[] },
): Promise<{ bytes: Uint8Array; clientId: string } | null> {
  for (const call of calls) {
    if (!call.url) continue
    const attempt: ProviderAttempt = { n: 0, started_at: Date.now() }
    try {
      const bytes = await downloadImage(call.url, deps.fetch, deps.signal, attempt, deps.waits ? { waits: deps.waits } : {})
      return { bytes: await pngOfShape(bytes, 'image/png', shape), clientId: call.clientId }
    } catch {
      // The next call's image, if any; the link itself is never logged.
    }
  }
  return null
}

// One deadline for the whole look-up (TLS searches and link downloads), started before anything
// else: the cron's 60 s also has to decode, store and confirm the image.
export const ARK_LOOKUP_MS = 30_000

// Every call is in the log and each record is an error answer: Ark made nothing.
export function allRefused(records: readonly ArkLogRecord[], clientIds: readonly string[]): boolean {
  return clientIds.every((id) => {
    const own = records.filter((record) => record.clientId === id)
    return own.length > 0 && own.every((record) => record.statusCode !== null && record.statusCode !== 200)
  })
}

// One usage per call, however many records the log keeps for it.
function usagesOf(calls: readonly LoggedCall[]): FoundUsage[] {
  const seen = new Map<string, FoundUsage>()
  for (const call of calls) if (call.usage && !seen.has(call.clientId)) seen.set(call.clientId, { clientId: call.clientId, usage: call.usage })
  return [...seen.values()]
}

// The cron's look-up (held-recovery.ts): each recoverable call of the job in Ark's log, priced
// with the job's own provider line. A job on another adapter (or a line since deleted) has nothing
// to find there.
export function arkLookUp(
  search: TlsSearch,
  deps: { db: SupabaseClient; fetch: typeof fetch; now: () => Date; cnyPerUsd: number; timeoutMs?: number },
): LookUp {
  return async (job, clientIds) => {
    const signal = AbortSignal.timeout(deps.timeoutMs ?? ARK_LOOKUP_MS)
    const row = job.provider ? await findProviderRow(deps.db, job.provider).catch(() => null) : null
    if (!row || row.adapter !== 'ark_images' || !job.note) return { usages: [], image: null, refused: false }
    const line: RecoveryLine = { model: row.model, listPrice: currentListPrice(row), cnyPerUsd: deps.cnyPerUsd }
    const { shape } = job.note
    const png: PngShape = { resolution: shape.resolution, aspectRatio: shape.aspect_ratio, ...(shape.source ? { source: shape.source } : {}) }
    const window = { from: job.createdAt.getTime() - 60_000, to: deps.now().getTime() }
    const records = (await Promise.all(clientIds.map((id) => searchArkLog(search, id, window, { ...deps, signal })))).flat()
    const calls = billedCalls(records, line, png, job.note.input_images)
    const image = await recoveredImage(calls, png, { fetch: deps.fetch, signal })
    return { usages: usagesOf(calls), image: image?.bytes ?? null, refused: calls.length === 0 && allRefused(records, clientIds) }
  }
}
