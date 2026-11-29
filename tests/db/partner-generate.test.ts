import { randomUUID } from 'node:crypto'

import type { Client } from 'pg'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { reserveJob, runGeneration } from '@/core/jobs'
import { handleGenerate, revokeLink, type FetchLike, type GenerateRequest } from '@/core/partner'
import { applyWatermark } from '@/core/storage'

import { png } from '../fakes/images'
import { createMemoryStore } from '../fakes/memory-store'
import { fakeProvider, jobCount, seedTemplate, type FakeBehaviour } from './generation-fixtures'
import { connectAdmin, profileOf } from './helpers'
import { linkedUser, partnerRequest, routeDeps } from './partner-fixtures'
import { adminActor, months, partner } from './partner-promo-fixtures'
import { serviceSupabase } from './supabase-env'

// AGENTS §7 item 7 + TASKS T7: one Idempotency-Key charges once, 402 carries top_up_url,
// revoked links 401, and a bad image URL is a 422 before any credit moves. Real local
// Supabase (the web's reserve/confirm/refund SQL), fake R2, fake OpenAI, fake fetch.

let db: Client
let photoTemplate: string
let webOnlyTemplate: string

beforeAll(async () => {
  db = await connectAdmin()
  photoTemplate = await seedTemplate(db, { visibleIn: ['web', 'partner'] })
  webOnlyTemplate = await seedTemplate(db, { visibleIn: ['web'] })
})

afterAll(async () => {
  await db.end()
})

const freeformCopy = { prompt: 'a bowl of ramen on slate' }
const freeform: GenerateRequest = { template_id: 'freeform', inputs: { copy: freeformCopy } }

async function setup(behaviour: FakeBehaviour = 'ok', credits = 3) {
  const userId = await linkedUser(db, { credits })
  const r2 = createMemoryStore()
  const fake = fakeProvider(behaviour)
  const fetch = vi.fn<FetchLike>(async () => new Response((await png(3000, 1500)).slice()))
  const deps = { ...routeDeps(r2.store), provider: fake.provider, providerTimeoutMs: 200, fetch }
  const generate = (body: unknown, key: string | undefined = randomUUID()) =>
    handleGenerate(partnerRequest('/api/partner/generate', { method: 'POST', account: userId, idempotencyKey: key, body }), deps)
  return { userId, r2, fake, fetch, generate, deps }
}

describe('POST /api/partner/generate: success', () => {
  it('generates freeform through the web credit path with source graylum and a 7-day URL', async () => {
    const { userId, generate } = await setup()
    const response = await generate(freeform, 'call-1')
    expect(response.status).toBe(200)
    const body = await response.json()
    // Partner jobs are Standard: freeform's '1k' price (2), whatever the caller sends (T16).
    expect(body).toMatchObject({ status: 'succeeded', credits_charged: 2, credits_remaining: 1, free_credits_remaining: 0 })
    expect(body.image_url).toBe(`memory://get/outputs/${userId}/${body.job_id}.png?expires=604800`)
    const { rows } = await db.query('select source, idempotency_key, status from public.generation_jobs where id = $1', [body.job_id])
    expect(rows[0]).toEqual({ source: 'graylum', idempotency_key: 'call-1', status: 'succeeded' })
  })

  // A work made with free credits never leaves as its clean original (Owner 2026-11-22); since
  // 2026-11-29 a personal one's link is to its corner-marked copy at full size, kept with the work.
  it('links a free work to its protected copy, never the original', async () => {
    const userId = await linkedUser(db, { freeCredits: 3 })
    const r2 = createMemoryStore()
    const deps = { ...routeDeps(r2.store), provider: fakeProvider().provider, providerTimeoutMs: 200 }
    const response = await handleGenerate(partnerRequest('/api/partner/generate', { method: 'POST', account: userId, idempotencyKey: randomUUID(), body: freeform }), deps)
    const body = await response.json()
    expect(body).toMatchObject({ status: 'succeeded', free_credits_remaining: 1 })
    const key = `outputs/${userId}/${body.job_id}-protected-p2c.jpg`
    expect(body.image_url).toBe(`memory://get/${key}?expires=604800`)
    const copy = r2.objects.get(key)!.body
    expect(Buffer.from(copy).equals(Buffer.from(r2.objects.get(`outputs/${userId}/${body.job_id}.png`)!.body))).toBe(false)
    expect((await sharp(copy).metadata()).format).toBe('jpeg')
  })

  // An org seat paying with the org's promotion share (org_id stamped, 1941): its link is the
  // sample, never the corner copy, which would then sit under the shared protected key.
  it('links a promotion work to its sample', async () => {
    const userId = await linkedUser(db, {})
    const actor = await adminActor(db)
    const m = await months(db)
    const { orgId, owner } = await partner(db, actor)
    await db.query('select admin_partner_promo_topup($1,$2)', [actor, { org_id: orgId, recipient: owner, period: m.current, credits: 500, reason: 't', request_key: randomUUID() }])
    await db.query('select org_join($1,(select invite_token from orgs where id=$2))', [userId, orgId])
    await db.query('select org_allocate_promo($1,$2,$3,$4)', [owner, userId, 10, randomUUID()])
    const r2 = createMemoryStore()
    const deps = { ...routeDeps(r2.store), provider: fakeProvider().provider, providerTimeoutMs: 200 }
    const body = await (await handleGenerate(partnerRequest('/api/partner/generate', { method: 'POST', account: userId, idempotencyKey: randomUUID(), body: freeform }), deps)).json()
    expect(body).toMatchObject({ status: 'succeeded' })
    expect((await db.query('select org_id, credit_pool from public.generation_jobs where id = $1', [body.job_id])).rows[0]).toEqual({ org_id: orgId, credit_pool: 'free' })
    const key = `outputs/${userId}/${body.job_id}-protected-p2s.jpg`
    expect(body.image_url).toBe(`memory://get/${key}?expires=604800`)
    const sample = await applyWatermark(r2.objects.get(`outputs/${userId}/${body.job_id}.png`)!.body, 'sample')
    expect(Buffer.from(r2.objects.get(key)!.body).equals(Buffer.from(sample))).toBe(true)
  })

  it('fetches the image URL, downsizes it and feeds it to the model', async () => {
    const { fake, fetch, generate } = await setup()
    const body = { template_id: photoTemplate, inputs: { copy: { dish: 'salmon' } }, image: 'https://img.graylum.com/u/1.png' }
    expect((await generate(body)).status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fake.calls[0]?.images[0]?.contentType).toBe('image/jpeg')
  })
})

describe('POST /api/partner/generate: Idempotency-Key', () => {
  it('replays return the same job and charge once', async () => {
    const { userId, fake, generate } = await setup()
    const first = await (await generate(freeform, 'call-x')).json()
    const again = await (await generate(freeform, 'call-x')).json()
    expect(again.job_id).toBe(first.job_id)
    expect(fake.generate).toHaveBeenCalledTimes(1)
    expect((await profileOf(db, userId)).credits).toBe(1)
    expect(await jobCount(db, userId)).toBe(1)
  })

  it('concurrent requests with one key make one job and one charge', async () => {
    const { userId, fake, generate } = await setup()
    const responses = await Promise.all([1, 2, 3].map(() => generate(freeform, 'call-race')))
    const bodies = await Promise.all(responses.map((r) => r.json()))
    expect(new Set(bodies.map((b) => b.job_id)).size).toBe(1)
    expect(responses.map((r) => r.status).sort()).toContain(200)
    expect(fake.generate).toHaveBeenCalledTimes(1)
    expect((await profileOf(db, userId)).credits).toBe(1)
  })

  // The interleaving behind the CI flake (2026-11-06): request B looked the key up before
  // request A inserted its job, so B went on into runGeneration while A's job was running. On a
  // Starter account (one job in flight) the rate limit counted A's job against B and B got a
  // 429 instead of A's job. Reserving A's row first makes that interleaving deterministic.
  it('a same-key request that reaches generation while the first is in flight joins that job, not a 429', async () => {
    const { userId, fake, deps } = await setup()
    const first = await reserveJob(deps.db, {
      jobId: randomUUID(),
      userId,
      module: 'image',
      templateId: 'freeform',
      source: 'graylum',
      idempotencyKey: 'call-late',
      inputs: { copy: freeformCopy, resolution: '1k', attempt_id: randomUUID() },
    })
    const view = await runGeneration(deps, {
      userId,
      source: 'graylum',
      templateId: 'freeform',
      inputKey: null,
      copy: freeformCopy,
      idempotencyKey: 'call-late',
    })
    expect(view).toMatchObject({ id: first.id, status: 'running' })
    expect(fake.generate).not.toHaveBeenCalled()
    expect((await profileOf(db, userId)).credits).toBe(1)
    expect(await jobCount(db, userId)).toBe(1)
  })

  it('a different key still waits its turn on a one-job account', async () => {
    const { userId, deps } = await setup()
    await reserveJob(deps.db, {
      jobId: randomUUID(),
      userId,
      module: 'image',
      templateId: 'freeform',
      source: 'graylum',
      idempotencyKey: 'call-a',
      inputs: { copy: freeformCopy, resolution: '1k', attempt_id: randomUUID() },
    })
    const other = runGeneration(deps, { userId, source: 'graylum', templateId: 'freeform', inputKey: null, copy: freeformCopy, idempotencyKey: 'call-b' })
    await expect(other).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    expect(await jobCount(db, userId)).toBe(1)
  })

  it('is required', async () => {
    const { userId, generate } = await setup()
    expect((await generate(freeform, '')).status).toBe(422)
    expect((await profileOf(db, userId)).credits).toBe(3)
  })

  it('replaying a refused job answers the same refusal without charging or calling the model', async () => {
    const { userId, fake, generate } = await setup('reject')
    const first = await generate(freeform, 'call-r')
    expect(first.status).toBe(422)
    const body = await first.json()
    expect(body).toMatchObject({ code: 'content_rejected', refunded: true })
    const again = await generate(freeform, 'call-r')
    expect(await again.json()).toMatchObject({ code: 'content_rejected', job_id: body.job_id })
    expect(fake.generate).toHaveBeenCalledTimes(1)
    expect((await profileOf(db, userId)).credits).toBe(3)
  })
})

describe('POST /api/partner/generate: errors', () => {
  it('402 quota_exhausted with top_up_url (and the given return_to) when out of credits', async () => {
    const { userId, generate } = await setup('ok', 0)
    const response = await generate({ ...freeform, return_to: 'https://graylum.com/chat/42' })
    expect(response.status).toBe(402)
    const body = await response.json()
    expect(body.code).toBe('quota_exhausted')
    expect(new URL(body.top_up_url).searchParams.get('return_to')).toBe('https://graylum.com/chat/42')
    expect(await jobCount(db, userId)).toBe(0)
  })

  it('500 generation_failed is refunded', async () => {
    const { userId, generate } = await setup('fail')
    const response = await generate(freeform)
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ code: 'generation_failed', refunded: true })
    expect((await profileOf(db, userId)).credits).toBe(3)
  })

  it('401 link_revoked after Disconnect', async () => {
    const { userId, generate } = await setup()
    await revokeLink(serviceSupabase(), userId)
    const response = await generate(freeform)
    expect(response.status).toBe(401)
    expect((await response.json()).code).toBe('link_revoked')
    expect((await profileOf(db, userId)).credits).toBe(3)
  })

  it('404s a web-only template, 422s missing fields and a bad return_to, all uncharged', async () => {
    const { userId, generate } = await setup()
    expect((await generate({ template_id: webOnlyTemplate })).status).toBe(404)
    expect((await generate({ template_id: 'freeform' })).status).toBe(422)
    expect((await generate({ ...freeform, return_to: 'https://evil.example/' })).status).toBe(422)
    expect((await generate({ ...freeform, inputs: { copy: { prompt: 'x', extra: 'y' } } })).status).toBe(422)
    expect((await profileOf(db, userId)).credits).toBe(3)
    expect(await jobCount(db, userId)).toBe(0)
  })
})

describe('POST /api/partner/generate: image URL (anti-SSRF), 422 without charging', () => {
  const withImage = (image: string) => ({ template_id: photoTemplate, inputs: { copy: { dish: 'x' } }, image })

  it.each([
    ['non-https', 'http://img.graylum.com/a.png'],
    ['outside the allowlist', 'https://evil.example/a.png'],
    ['internal address', 'https://169.254.169.254/latest/meta-data'],
  ])('%s is never fetched', async (_, image) => {
    const { userId, fetch, generate } = await setup()
    const response = await generate(withImage(image))
    expect(response.status).toBe(422)
    expect((await response.json()).code).toBe('invalid_input')
    expect(fetch).not.toHaveBeenCalled()
    expect((await profileOf(db, userId)).credits).toBe(3)
  })

  it('too big is refused', async () => {
    const { userId, fetch, generate } = await setup()
    fetch.mockImplementation(async () => new Response('x', { headers: { 'content-length': String(25 * 1024 * 1024) } }))
    expect((await generate(withImage('https://img.graylum.com/big.png'))).status).toBe(422)
    expect((await profileOf(db, userId)).credits).toBe(3)
    expect(await jobCount(db, userId)).toBe(0)
  })
})
