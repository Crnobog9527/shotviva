import type { SupabaseClient } from '@supabase/supabase-js'

import { logger } from '../logger'

// The sign-up place (account_signup_geo, 2073): what Vercel's edge derived from the visitor's IP,
// read from its request headers, so no IP leaves for a lookup service. Absent outside Vercel.

export type SignupGeo = { country: string | null; region: string | null; city: string | null }

const COUNTRY = /^[A-Z]{2}$/
const REGION = /^[A-Z0-9]{1,3}$/

function decodedCity(raw: string | null): string | null {
  if (!raw) return null
  let text = raw
  try {
    text = decodeURIComponent(raw)
  } catch {
    // Not URL-encoded after all: keep it as sent.
  }
  const flat = text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80)
  return flat || null
}

const pick = (value: string | null, rule: RegExp) => {
  const trimmed = value?.trim().toUpperCase()
  return trimmed && rule.test(trimmed) ? trimmed : null
}

export function signupGeoOf(headers: Pick<Headers, 'get'>): SignupGeo | null {
  const country = pick(headers.get('x-vercel-ip-country'), COUNTRY)
  const geo = { country, region: pick(headers.get('x-vercel-ip-country-region'), REGION), city: decodedCity(headers.get('x-vercel-ip-city')) }
  return geo.country || geo.region || geo.city ? geo : null
}

// Written once, at the sign-in that stored the account's signup_ip. Never throws: a sign-in must
// not fail for it.
export async function recordSignupGeo(admin: SupabaseClient, userId: string, geo: SignupGeo | null): Promise<void> {
  if (!geo) return
  const { error } = await admin.from('account_signup_geo').upsert({ user_id: userId, ...geo }, { onConflict: 'user_id', ignoreDuplicates: true })
  if (error) logger.warn('recording signup geo failed', { userId, code: error.code })
}
