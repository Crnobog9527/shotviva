import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

const run = promisify(execFile)
const actor = '328576a9-f5b8-4c5d-b180-fe7b15deb02c'
const org = '00000000-0000-4000-8000-00000000000a'
const user = '00000000-0000-4000-8000-000000000001'

// The package is CommonJS, so tsx compiles scripts to cjs, where a top-level await does not run.
// Runs the documented entry points (pnpm script and the long tsx form) against a fake PostgREST.
it('runs the dry run and the apply through the documented commands', async () => {
  const calls: { url: string; body: Record<string, unknown> }[] = []
  const http = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    calls.push({ url: request.url ?? '', body: JSON.parse(Buffer.concat(chunks).toString()) })
    response.setHeader('content-type', 'application/json')
    response.end(request.url?.endsWith('/admin_org_promo_held')
      ? JSON.stringify([{ org_id: org, org_name: 'Acme', org_status: 'active', promo_pool_credits: 650, promo_expires_at: null, user_id: user, held: 300, free: 400, back: 300 }])
      : JSON.stringify({ applied: true, total: 300, members: [{ user_id: user, credits: 300 }], promo_pool_credits: 950 }))
  })
  await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve))
  const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${(http.address() as AddressInfo).port}`,
    SUPABASE_SERVICE_ROLE_KEY: 'local-fixture-key', SHOTVIVA_IMPORT_ADMIN_ID: actor }
  try {
    const dry = await run('pnpm', ['--silent', 'org:promo-return-held'], { env })
    expect(dry.stdout).toContain(`--apply ${org}=300`)
    const long = await run('pnpm', ['tsx', '--env-file-if-exists=.env.local', 'scripts/org-promo-return-held.ts'], { env })
    expect(long.stdout).toContain('共 1 个企业，1 个成员，退回 300 积分')
    const applied = await run('pnpm', ['--silent', 'org:promo-return-held', '--apply', `${org}=300`], { env })
    expect(applied.stdout).toContain('已执行（apply）')
    expect(calls.map(c => c.url)).toEqual(['/rest/v1/rpc/admin_org_promo_held', '/rest/v1/rpc/admin_org_promo_held', '/rest/v1/rpc/admin_org_promo_return_held'])
    expect(calls[2]?.body).toEqual({ p_actor: actor, p_org: org, p_expected: 300 })
    // A bad argument fails before any call, with a non-zero exit.
    await expect(run('pnpm', ['--silent', 'org:promo-return-held', '--apply', 'acme=1'], { env })).rejects.toMatchObject({ stderr: expect.stringContaining('not <org-id>=<total>') })
    expect(calls).toHaveLength(3)
  } finally {
    await new Promise<void>(resolve => http.close(() => resolve()))
  }
}, 40_000)
