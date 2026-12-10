import { describe, expect, it } from 'vitest'

import { assertLoopback, localStack, NotLocalError } from './a11y-local'

const local = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  SUPABASE_SERVICE_ROLE_KEY: 'local-default',
}

describe('the signed-in scan only reaches this machine', () => {
  it('accepts the local stack and a localhost build', () => {
    expect(localStack('http://localhost:3000', local)).toMatchObject({ origin: 'http://localhost:3000', apiUrl: 'http://127.0.0.1:54321' })
  })

  it.each([
    ['a hosted Supabase project', { ...local, NEXT_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co' }],
    ['a remote database', { ...local, SUPABASE_DB_URL: 'postgresql://postgres:x@db.abcdefghijklmnop.supabase.co:5432/postgres' }],
    ['a look-alike host', { ...local, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1.example.com:54321' }],
    ['no Supabase URL', { ...local, NEXT_PUBLIC_SUPABASE_URL: undefined }],
    ['no service key', { ...local, SUPABASE_SERVICE_ROLE_KEY: undefined }],
  ])('refuses %s', (_, env) => {
    expect(() => localStack('http://localhost:3000', env)).toThrow(NotLocalError)
  })

  it.each(['https://shotviva.com', 'https://shotviva-qa-user.vercel.app', 'http://localhost.shotviva.com'])('refuses a deployed site, %s', (origin) => {
    expect(() => localStack(origin, local)).toThrow(NotLocalError)
  })

  // node-postgres reads ?host= / ?hostaddr= over the URL's host: a loopback URL with one must not pass.
  it.each([
    'postgresql://postgres:postgres@127.0.0.1:54322/postgres?host=db.example.com',
    'postgresql://postgres:postgres@127.0.0.1:54322/postgres?hostaddr=203.0.113.5',
    'postgresql://postgres:postgres@localhost:54322/postgres?host=/var/run/postgresql',
  ])('refuses a database URL that names another host in its query, %s', (dbUrl) => {
    expect(() => localStack('http://localhost:3000', { ...local, SUPABASE_DB_URL: dbUrl })).toThrow(NotLocalError)
  })

  it('refuses a value that is not a URL', () => {
    expect(() => assertLoopback('127.0.0.1:54321', 'x')).toThrow(NotLocalError)
  })
})
