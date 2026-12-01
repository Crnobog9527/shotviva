import { randomUUID } from 'node:crypto'

import type { Client } from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import { handleGenerate, handleTemplates, type GenerateRequest } from '@/core/partner'

import { createMemoryStore } from '../fakes/memory-store'
import { fakeProvider, seedTemplate } from './generation-fixtures'
import { connectAdmin, createUser } from './helpers'
import { linkedUser, partnerRequest, routeDeps } from './partner-fixtures'

// 2050: the tier partner (Graylum) calls are made and priced at is an admin setting
// (system_settings 'partner_resolution', no row = 1K). The catalogue, the price shown, the charge
// and the refusal all follow it; a template that does not sell it is not offered, with no fallback.

let db: Client
let admin: string
let template: string

beforeAll(async () => {
  db = await connectAdmin()
  admin = await createUser(db)
  await db.query("update public.profiles set role='admin' where id=$1", [admin])
  template = await seedTemplate(db, { visibleIn: ['web', 'partner'], copy: [], images: { min: 0, max: 1 }, credits: { '1k': 2, '2k': 4, '3k': 6 } })
})
// Every test leaves the site on the default (no row), as production is until an admin saves.
afterEach(async () => {
  await db.query("delete from public.system_settings where key='partner_resolution'")
  await db.query('update public.template_sale_approvals set unpriced_resolutions=$2 where template_id=$1', [template, []])
})
afterAll(async () => {
  await db.end()
})

const tier = async () => (await db.query('select public.partner_resolution() t')).rows[0].t as string
const setTier = (to: string, expected: string, actor = admin) =>
  db.query('select public.admin_set_partner_resolution($1,$2,$3) t', [actor, to, expected])
const closeTiers = (tiers: string[]) =>
  db.query('update public.template_sale_approvals set unpriced_resolutions=$2 where template_id=$1', [template, tiers])
const aspects = async () =>
  (await db.query('select admin.partner_image_aspects(t) a from public.templates t where t.id=$1', [template])).rows[0].a as string[]

async function listed(): Promise<{ id: string; credits_cost: number } | undefined> {
  const body = (await (await handleTemplates(partnerRequest('/api/partner/templates'), routeDeps())).json()) as { templates: { id: string; credits_cost: number }[] }
  return body.templates.find((t) => t.id === template)
}

async function generate(credits = 20) {
  const userId = await linkedUser(db, { credits })
  const deps = { ...routeDeps(createMemoryStore().store), provider: fakeProvider().provider, providerTimeoutMs: 200 }
  const body: GenerateRequest = { template_id: template, inputs: { copy: {} } }
  const response = await handleGenerate(partnerRequest('/api/partner/generate', { method: 'POST', account: userId, idempotencyKey: randomUUID(), body }), deps)
  return { userId, status: response.status, body: await response.json() }
}

describe('the partner tier setting', () => {
  it('is 1K until an admin saves another, and records who changed it', async () => {
    expect(await tier()).toBe('1k')
    expect((await setTier('2k', '1k')).rows[0].t).toBe('2k')
    expect(await tier()).toBe('2k')
    const { rows } = await db.query("select user_id, reason from public.admin_audit_log where action='partner_resolution' and user_id=$1 order by id desc limit 1", [admin])
    expect(rows[0]).toMatchObject({ user_id: admin })
    expect(JSON.parse(rows[0].reason)).toEqual({ before: '1k', after: '2k' })
  })

  it('refuses a stale page, a non-admin, an unknown tier, and any client role', async () => {
    await setTier('4k', '1k')
    await expect(setTier('2k', '1k')).rejects.toThrow('PARTNER_TIER_CHANGED')
    const user = await createUser(db)
    await expect(setTier('2k', '4k', user)).rejects.toThrow('NOT_ADMIN')
    await expect(setTier('3k', '4k')).rejects.toThrow('INVALID_INPUT')
    expect(await tier()).toBe('4k')
    for (const role of ['anon', 'authenticated']) {
      await db.query('begin')
      await db.query(`set local role ${role}`)
      await expect(db.query('select public.admin_set_partner_resolution($1,$2,$3)', [admin, '1k', '4k'])).rejects.toThrow('permission denied')
      await db.query('rollback')
    }
  })
})

describe('the partner catalogue follows the setting', () => {
  it('offers a template only while it sells the configured tier', async () => {
    expect(await aspects()).toEqual(['4:5', '1:1'])
    await closeTiers(['1k'])
    // Default 1K: no longer sold, so not offered to the partner.
    expect(await aspects()).toEqual([])
    expect(await listed()).toBeUndefined()
    await setTier('2k', '1k')
    expect(await aspects()).toEqual(['4:5', '1:1'])
    expect(await listed()).toMatchObject({ credits_cost: 4 })
  })

  it('shows the price at the configured tier', async () => {
    expect(await listed()).toMatchObject({ credits_cost: 2 })
    await setTier('4k', '1k')
    expect(await listed()).toMatchObject({ credits_cost: 6 })
  })
})

describe('partner generate follows the setting', () => {
  it('makes and charges the job at the configured tier', async () => {
    await setTier('2k', '1k')
    const { status, body } = await generate()
    expect(status).toBe(200)
    expect(body).toMatchObject({ status: 'succeeded', credits_charged: 4, credits_remaining: 16 })
    const { rows } = await db.query('select inputs->>\'resolution\' r, credits_cost from public.generation_jobs where id=$1', [body.job_id])
    expect(rows[0]).toEqual({ r: '2k', credits_cost: 4 })
  })

  it('refuses a template that does not sell the configured tier, charging nothing, never another tier', async () => {
    await closeTiers(['2k'])
    await setTier('2k', '1k')
    const { userId, status, body } = await generate()
    expect(status).not.toBe(200)
    expect(body.job_id).toBeUndefined()
    const { rows } = await db.query('select credits from public.profiles where id=$1', [userId])
    expect(rows[0].credits).toBe(20)
    expect((await db.query('select 1 from public.generation_jobs where user_id=$1', [userId])).rowCount).toBe(0)
  })
})
