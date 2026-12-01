import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { connectAdmin, createPricedTemplate, createUser } from './helpers'

// 2049: the web catalogue's sale check looks at the cheapest tier a template still sells, so a
// template whose 1K is closed (「不卖这一档」) stays listed on its 2K / 4K, and one that sells no
// tier its route makes drops out. Before, 1K was always the tier checked: closing 1K hid it.
const provider = randomUUID()
const tag = provider + '/t2049-test'
let db: Client
let user: string
let template: string

beforeEach(async () => {
  db = await connectAdmin()
  await db.query('begin')
  await db.query("select pg_advisory_xact_lock_shared(hashtextextended('shotviva.template_catalog',0))")
  user = await createUser(db, { credits: 1000 })
  template = await createPricedTemplate(db, { '1k': 120, '2k': 120, '3k': 360 })
  await db.query(`insert into public.ai_providers(id,label,adapter,model,resolutions,estimated_image_costs)
    values($1,'T2049 fixture','openai_images','t2049-test','{1k,2k,3k}','{"1k":0.01,"2k":0.01,"3k":0.01}')`, [provider])
  await db.query("insert into public.template_prompts(template_id,body,provider_id) values($1,'Fixture',$2)", [template, provider])
  await db.query(`insert into public.system_settings(key,value) values('pricing_catalog_version','"v2"')
    on conflict(key) do update set value=excluded.value`)
})
afterEach(async () => { await db.query('rollback'); await db.end() })

// What a visitor's page reads: web_templates and the catalogue entries, as anon.
async function listed(id: string) {
  await db.query('savepoint as_anon')
  await db.query('set local role anon')
  const one = (await db.query('select 1 from public.web_templates(p_template_id=>$1)', [id])).rowCount === 1
  const grid = (await db.query("select 1 from public.web_catalogue_entries where template_id=$1", [id])).rowCount === 1
  await db.query('rollback to as_anon')
  expect(grid).toBe(one)
  return one
}
const closeTiers = (id: string, tiers: string[]) =>
  db.query('update public.template_sale_approvals set unpriced_resolutions=$2 where template_id=$1', [id, tiers])
const hidden = async () =>
  (await db.query('select public.admin_sale_floor_hidden() h')).rows[0].h as Array<Record<string, unknown>>
async function jobs(resolution: string, cost: number, n: number) {
  await db.query('set local session_replication_role = replica')
  await db.query(`insert into public.generation_jobs (id,user_id,module,template_id,inputs,provider,source,status,
      visibility,credits_cost,credit_pool,cost_usd,output_key,finished_at)
    select gen_random_uuid(),$1,'image',$2,$3,$4,'web','succeeded','private',1,'paid',$5,'t2049/x',now()
    from generate_series(1,$6)`, [user, template, JSON.stringify({ resolution, quality: 'medium' }), tag, cost, n])
  await db.query('set local session_replication_role = origin')
}

it('keeps a template whose 1K is closed on the web, sold from its 2K', async () => {
  expect(await listed(template)).toBe(true)
  await closeTiers(template, ['1k'])
  expect(await listed(template)).toBe(true)
  await closeTiers(template, ['1k', '2k'])
  expect(await listed(template)).toBe(true)
})

it('drops a template out when its route makes none of the tiers it still sells', async () => {
  await db.query("update public.ai_providers set resolutions='{1k}' where id=$1", [provider])
  expect(await listed(template)).toBe(true)
  await closeTiers(template, ['1k'])
  expect(await listed(template)).toBe(false)
  expect((await hidden()).find(r => r.template_id === template)).toMatchObject({ reason: 'route_unsupported', tier: null, floor: null })
})

it('checks the cheapest sold tier against its floor, not 1K', async () => {
  await closeTiers(template, ['1k'])
  // Expensive 1K jobs no longer matter: 1K is not sold.
  await jobs('1k', 5, 10)
  expect(await listed(template)).toBe(true)
  // Expensive 2K jobs put the floor of the tier it does sell above its price.
  await jobs('2k', 5, 10)
  expect(await listed(template)).toBe(false)
  expect((await hidden()).find(r => r.template_id === template)).toMatchObject({
    reason: 'below_floor', tier: '2k', price: 120, route: tag, floor: { basis: 'p95', samples: 10 },
  })
})

it('still checks 1K while the template sells it, as before', async () => {
  await jobs('1k', 5, 10)
  expect(await listed(template)).toBe(false)
  expect((await hidden()).find(r => r.template_id === template)).toMatchObject({ reason: 'below_floor', tier: '1k', price: 120 })
})
