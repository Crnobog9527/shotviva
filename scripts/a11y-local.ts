// The signed-in accessibility scan (scripts/a11y-app.ts) creates a throwaway account, seeds a few
// templates and signs in through the site's own /auth/confirm email link. It needs a service-role
// key for that, so it only ever talks to a stack on this machine: the local Supabase that CI's
// a11y job starts (`supabase start`, whose keys are the CLI's published defaults) and the build
// served from localhost. Anything else is refused before a request is made.

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

export class NotLocalError extends Error {}

export function assertLoopback(value: string | undefined, what: string): URL {
  if (!value) throw new NotLocalError(`${what} is not set`)
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new NotLocalError(`${what} is not a URL`)
  }
  if (!LOOPBACK.has(url.hostname)) throw new NotLocalError(`${what} must be on this machine (localhost, 127.0.0.1 or [::1]), not ${url.hostname}`)
  if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new NotLocalError(`${what} has an unexpected scheme ${url.protocol}`)
  }
  // node-postgres takes ?host= / ?hostaddr= (and a socket path) over the URL's own host, so a
  // query string could point the connection elsewhere. The local stack's URLs carry none.
  if (url.search) throw new NotLocalError(`${what} must not carry query parameters (${url.search})`)
  return url
}

export type LocalStack = { origin: string; apiUrl: string; serviceRoleKey: string; dbUrl: string }

// NEXT_PUBLIC_SUPABASE_URL is the one the build under test talks to, so the scan seeds the same
// stack the pages read.
export function localStack(origin: string, env: Readonly<Record<string, string | undefined>> = process.env): LocalStack {
  const site = assertLoopback(origin, 'The site under test')
  const api = assertLoopback(env.NEXT_PUBLIC_SUPABASE_URL, 'NEXT_PUBLIC_SUPABASE_URL')
  const db = assertLoopback(env.SUPABASE_DB_URL, 'SUPABASE_DB_URL')
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceRoleKey) throw new NotLocalError('SUPABASE_SERVICE_ROLE_KEY is not set (the local stack’s, from `supabase status -o env`)')
  return { origin: site.origin, apiUrl: api.origin, serviceRoleKey, dbUrl: db.toString() }
}
