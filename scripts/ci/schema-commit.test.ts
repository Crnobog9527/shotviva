import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))
const schema = 'supabase/schema.sql'
const append = 'scripts/check-migrations-append-only.sh'
const expand = 'scripts/check-migrations-destructive.ts'
const stale = 'scripts/check-stale-revert.sh'
const state = 'scripts/ci/schema-pr-state.sh'
const writer = 'scripts/ci/schema-commit.sh'
let dir: string

function git(...args: string[]) {
  return execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.org', ...args], { cwd: dir }).toString().trim()
}

function write(path: string, data: string) {
  mkdirSync(dirname(join(dir, path)), { recursive: true })
  writeFileSync(join(dir, path), data)
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'schema-commit-'))
  git('init', '-q', '-b', 'main')
  // Local remote and stand-in for posting check results; no GitHub credentials or network.
  git('remote', 'add', 'origin', dir)
  write('bin/gh', [
    '#!/bin/sh',
    'case "$2" in',
    `  */pulls/*) jq -n --arg sha "$(git rev-parse pr)" '{head:$sha,title:"",base:"main"}' ;;`,
    '  *) echo "$*" >> "$CHECK_LOG" ;;',
    'esac',
  ].join('\n'))
  execFileSync('chmod', ['+x', join(dir, 'bin/gh')])
  for (const script of [append, expand, stale, state, writer]) {
    mkdirSync(dirname(join(dir, script)), { recursive: true })
    copyFileSync(join(root, script), join(dir, script))
  }
  write(schema, 'ancient snapshot')
  git('add', schema)
  git('commit', '-qm', 'earlier snapshot')
  write(schema, 'old snapshot')
  write('supabase/migrations/0001_base.sql', 'create table existing (id int);')
  git('add', '.')
  git('commit', '-qm', 'base')
  git('checkout', '-qb', 'pr')
  write(append, '#!/bin/sh\nexit 0\n')
  write(expand, 'process.exit(0)\n')
  write(writer, '#!/bin/sh\nexit 0\n')
  write(stale, '#!/bin/sh\nexit 0\n')
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

function run(regenerated = 'regenerated') {
  git('add', '.')
  git('commit', '-qm', 'candidate')
  const head = git('rev-parse', 'HEAD')
  write(schema, regenerated)
  git('add', schema)
  const tree = git('write-tree')
  git('checkout', '-qf', 'main')
  write('fix.sql', regenerated)
  const result = spawnSync('bash', [writer], {
    cwd: dir, encoding: 'utf8', env: {
      ...process.env, PATH: join(dir, 'bin') + ':' + process.env.PATH, CHECK_LOG: join(dir, 'checks'), GITHUB_OUTPUT: join(dir, 'outputs'),
      OLD_HEAD: head, HEAD_REF: 'pr', TREE: tree, FIX_FILE: join(dir, 'fix.sql'), GH_TOKEN: 'fixture',
      CHECKS_RESULT: 'success', DB_RESULT: 'success', GATE_RESULT: 'success', RUN_URL: 'local-test', REPO: 'fixture/repo', PR_TITLE: '', PR_BASE: 'main', PR_NUMBER: '1',
    },
  })
  return { result, head, tree }
}

it.each([
  ['0001_base.sql', 'select 1;', 'modified: supabase/migrations/0001_base.sql'],
  ['0002_new.sql', 'drop table existing;', 'drops table existing'],
])('blocks the auto-commit for %s even when the PR replaces every guard with success', (file, sql, finding) => {
  write('supabase/migrations/' + file, sql)
  const { result, head } = run()
  expect(result.status).toBe(1)
  expect(result.stdout).toContain(finding)
  expect(git('rev-parse', 'pr')).toBe(head)
})

it('blocks a regenerated snapshot that silently restores an old main blob', () => {
  const { result, head } = run('ancient snapshot')
  expect(result.status).toBe(1)
  expect(result.stdout).toContain('supabase/schema.sql is back to its state before')
  expect(git('rev-parse', 'pr')).toBe(head)
})

it('pushes only the verified schema child and posts the guard results for a safe migration', () => {
  write('supabase/migrations/0002_new.sql', 'create table extra (id int);')
  const { result, head, tree } = run()
  expect(result.status, result.stderr).toBe(0)
  expect(git('rev-parse', 'pr^')).toBe(head)
  expect(git('rev-parse', 'pr^{tree}')).toBe(tree)
  expect(git('diff', '--name-only', head, 'pr')).toBe(schema)
  const checks = readFileSync(join(dir, 'checks'), 'utf8')
  expect(checks).toContain('name=stale / no silent reverts of recent main')
  expect(checks).toContain('name=CI gate -f head_sha=' + git('rev-parse', 'pr') + ' -f status=completed -f conclusion=success')
  expect(checks).toContain('name=append / merged migrations unchanged')
  expect(checks).toContain('name=expand / new migrations keep the deployed code working')
  // The codex-findings job in ci.yml posts "Codex findings" on exactly this commit.
  expect(readFileSync(join(dir, 'outputs'), 'utf8')).toBe(`new-head=${git('rev-parse', 'pr')}\n`)
})

it('retries only a still-propagating old head with unchanged PR metadata', () => {
  write('bin/sleep', '#!/bin/sh\nexit 0\n')
  write('bin/gh', [
    '#!/bin/sh',
    'count=$(cat calls); count=$((count + 1)); echo "$count" > calls',
    'sed -n "${count}p" responses',
  ].join('\n'))
  execFileSync('chmod', ['+x', join(dir, 'bin/sleep'), join(dir, 'bin/gh')])
  const old = { head: 'old', base: 'main', title: 'PR' }
  const next = { ...old, head: 'new' }
  const probes = [
    { replies: [...Array(7).fill(old), next], success: true, calls: 8 },
    { replies: [{ ...old, title: 'edited' }, next], success: false, calls: 1 },
    { replies: [{ ...old, base: 'retargeted' }, next], success: false, calls: 1 },
    { replies: [{ ...old, head: 'some-other-push' }, next], success: false, calls: 1 },
    { replies: Array(8).fill(old), success: false, calls: 8 },
  ]
  for (const probe of probes) {
    write('calls', '0')
    write('responses', probe.replies.map((row) => JSON.stringify(row)).join('\n') + '\n')
    const result = spawnSync('bash', [state, 'new', 'old'], { cwd: dir, env: {
      ...process.env, PATH: join(dir, 'bin') + ':' + process.env.PATH, PR_TITLE: 'PR', PR_BASE: 'main', REPO: 'fixture/repo', PR_NUMBER: '1',
    } })
    expect(result.status === 0).toBe(probe.success)
    expect(readFileSync(join(dir, 'calls'), 'utf8').trim()).toBe(String(probe.calls))
  }
})
