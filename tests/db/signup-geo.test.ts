import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { recordSignupGeo } from '@/core/auth/signup-geo'

import { connectAdmin, createUser } from './helpers'
import { anonSupabase, serviceSupabase } from './supabase-env'

// The sign-up place (Owner 2026-12-14, migration 2073): written once by the sign-in path with the
// service role, read by the admin only.

let db: Client
const service = serviceSupabase()
const rowOf = async (user: string) => (await db.query('select country, region, city from public.account_signup_geo where user_id = $1', [user])).rows[0]

beforeAll(async () => {
  db = await connectAdmin()
})

afterAll(async () => {
  await db.end()
})

describe('account_signup_geo', () => {
  it('keeps the first place written', async () => {
    const user = await createUser(db)
    await recordSignupGeo(service, user, { country: 'CN', region: 'GD', city: '深圳' })
    await recordSignupGeo(service, user, { country: 'US', region: 'CA', city: 'San Jose' })
    expect(await rowOf(user)).toEqual({ country: 'CN', region: 'GD', city: '深圳' })
  })

  it('refuses malformed values at the database', async () => {
    const user = await createUser(db)
    const { error } = await service.from('account_signup_geo').insert({ user_id: user, country: 'China' })
    expect(error).not.toBeNull()
  })

  it('gives clients nothing', async () => {
    const { data } = await anonSupabase().from('account_signup_geo').select('user_id')
    expect(data ?? []).toEqual([])
    const { error } = await anonSupabase().from('account_signup_geo').insert({ user_id: '00000000-0000-0000-0000-000000000000', country: 'US' })
    expect(error).not.toBeNull()
  })
})
