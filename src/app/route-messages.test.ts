import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

import { createTranslator } from 'next-intl'
import { describe, expect, it, vi } from 'vitest'

import { clientMessages, pickMessages, SERVER_ONLY_NAMESPACES } from '@/core/i18n'
import { loadMessages } from '@/site/i18n/messages'

import { ROUTE_MESSAGES } from './[locale]/client-message-keys'

// Each route segment hands its client components only the messages they read
// ([locale]/client-message-keys.ts). A client component that reads a key its route does not hand
// it would show the raw key, so this walks every route (marketing, sign-in, the app and admin, the
// error and not-found pages, and global-not-found) from its page and the layouts above it, follows
// the imports that end up in the browser (dynamic imports too: lazy dialogs and sheets), reads the
// namespaces that code uses, and fails unless the provider that code renders under hands all of
// them out, in both languages.
const SRC = resolve(__dirname, '..')
const ROOT = join(SRC, 'app/[locale]')
const SUFFIXES = ['', '.tsx', '.ts', '/index.tsx', '/index.ts']
const SEGMENT_FILES = ['layout.tsx', 'template.tsx', 'page.tsx', 'not-found.tsx', 'error.tsx', 'loading.tsx', 'default.tsx'] as const
const LOCALES = ['en', 'zh'] as const

const messages = Object.fromEntries(await Promise.all(LOCALES.map(async (locale) => [locale, await loadMessages(locale)] as const))) as Record<
  (typeof LOCALES)[number],
  Record<string, unknown>
>
const APP_KEYS = Object.keys(messages.en.app as object)

// ---------------------------------------------------------------------------------------------
// The browser side of a route: which source files its client code is made of.

// Comments mention APIs and keys in prose ("components pass `useTranslations(ns)`").
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

const resolved = new Map<string, string | null>()

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null
  if (!base) return null
  if (resolved.has(base)) return resolved.get(base)!
  const found = SUFFIXES.map((suffix) => base + suffix).find((path) => existsSync(path) && statSync(path).isFile())
  const target = found && !found.includes('.test.') ? found : null
  resolved.set(base, target)
  return target
}

type Names = ReadonlySet<string> | '*'
type Module = {
  text: string
  client: boolean
  imports: Array<{ spec: string; names: Names }>
  reexports: Array<{ spec: string; names: ReadonlyMap<string, string> | '*' }>
  // Defines exports of its own (not only re-exports from other files).
  local: boolean
}

const modules = new Map<string, Module>()

const nameList = (list: string) =>
  list
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith('type '))

function importsOf(text: string): Module['imports'] {
  const imports: Module['imports'] = []
  for (const match of text.matchAll(/^\s*import\s+(?!['"])(type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/gm)) {
    if (match[1]) continue
    const clause = match[2]!
    const named = /\{([\s\S]*)\}/.exec(clause)
    const wanted = new Set(named ? nameList(named[1]!).map((part) => part.split(/\s+as\s+/)[0]!.trim()) : [])
    if (clause.replace(/\{[\s\S]*\}/, '').replace(/\*\s+as\s+\w+/, '').replace(/,/g, '').trim()) wanted.add('default')
    if (/\*\s+as\s/.test(clause)) imports.push({ spec: match[3]!, names: '*' })
    else if (wanted.size > 0) imports.push({ spec: match[3]!, names: wanted })
  }
  for (const match of text.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)) imports.push({ spec: match[1]!, names: '*' })
  // import('…'), next/dynamic and React.lazy: the lazily loaded dialogs and sheets.
  for (const match of text.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) imports.push({ spec: match[1]!, names: '*' })
  return imports
}

function reexportsOf(text: string): Module['reexports'] {
  const reexports: Module['reexports'] = []
  for (const match of text.matchAll(/^\s*export\s+(type\s+)?\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/gm)) {
    if (match[1]) continue
    const pairs = nameList(match[2]!).map((part) => part.split(/\s+as\s+/).map((item) => item.trim()))
    reexports.push({ spec: match[3]!, names: new Map(pairs.map(([imported, exported]) => [exported ?? imported!, imported!])) })
  }
  for (const match of text.matchAll(/^\s*export\s+\*\s+from\s+['"]([^'"]+)['"]/gm)) reexports.push({ spec: match[1]!, names: '*' })
  // export * as ns from '…': the whole module, under one name.
  for (const match of text.matchAll(/^\s*export\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"]/gm)) reexports.push({ spec: match[2]!, names: new Map([[match[1]!, '*']]) })
  return reexports
}

// A 'use client' directive: the first statement, after any comments.
const isClientModule = (text: string) => /^\s*['"]use client['"]/.test(text)

function parse(file: string): Module {
  const known = modules.get(file)
  if (known) return known
  const raw = readFileSync(file, 'utf8')
  const text = withoutComments(raw)
  const reexports = reexportsOf(text)
  const local = reexports.length === 0 || /^\s*export\s+(default|async|function|const|let|class|enum|\{(?![^}]*\}\s*from))/m.test(text)
  const parsed: Module = { text, client: isClientModule(text), imports: importsOf(text), reexports, local }
  modules.set(file, parsed)
  return parsed
}

type Visit = [file: string, wanted: Names, client: boolean]

// The names a re-export passes on to its source file, under their names there.
function forwardedNames(names: ReadonlyMap<string, string> | '*', wanted: Names): Names {
  if (names === '*') return wanted
  const passed = wanted === '*' ? [...names.values()] : [...wanted].filter((name) => names.has(name)).map((name) => names.get(name)!)
  return passed.includes('*') ? '*' : new Set(passed)
}

// A barrel's re-exports that carry the wanted names, and whether the file's own code is wanted too.
function throughReexports(file: string, parsed: Module, wanted: Names, client: boolean): { next: Visit[]; ownCode: boolean } {
  const next: Visit[] = []
  const reexported = new Set<string>()
  for (const { spec, names } of parsed.reexports) {
    const target = resolveImport(file, spec)
    if (names !== '*') for (const name of names.keys()) reexported.add(name)
    if (!target) continue
    const forwarded = forwardedNames(names, wanted)
    if (forwarded === '*' || forwarded.size > 0) next.push([target, forwarded, client])
  }
  return { next, ownCode: wanted === '*' || (parsed.local && [...wanted].some((name) => !reexported.has(name))) }
}

// The client files reached from these entries: 'use client' files and everything they import. A
// barrel (index.ts) is followed only into the files that export the names imported from it, as the
// bundler does; a file that defines what is imported counts whole.
function clientFiles(entries: readonly string[]): Map<string, string> {
  const found = new Map<string, string>()
  const seen = new Set<string>()
  const queue: Visit[] = entries.map((file) => [file, '*', false])
  for (let at = 0; at < queue.length; at++) {
    const [file, wanted, parentClient] = queue[at]!
    const parsed = parse(file)
    // A client import of an action is a reference, not the action's server-side dependencies.
    if (/^\s*['"]use server['"]/.test(parsed.text)) continue
    const client = parentClient || parsed.client
    const key = `${file}|${wanted === '*' ? '*' : [...wanted].sort().join(',')}|${client}`
    if (seen.has(key)) continue
    seen.add(key)
    const { next, ownCode } = throughReexports(file, parsed, wanted, client)
    queue.push(...next)
    if (!ownCode) continue
    if (client) found.set(relative(SRC, file), parsed.text)
    for (const { spec, names } of parsed.imports) {
      const target = resolveImport(file, spec)
      if (target) queue.push([target, names, client])
    }
  }
  return found
}

// ---------------------------------------------------------------------------------------------
// What that code reads: a namespace, or for `app` (most of the catalogue) its subtree.

function readKeys(files: Map<string, string>): Map<string, string[]> {
  const keys = new Map<string, string[]>()
  const add = (key: string, file: string) => keys.set(key, [...(keys.get(key) ?? []), file])
  for (const [file, text] of files) {
    let wholeApp = false
    for (const match of text.matchAll(/useTranslations\(\s*['"]([A-Za-z0-9_.]+)['"]/g)) {
      const [ns, sub] = match[1]!.split('.')
      if (ns !== 'app') add(ns!, file)
      else if (sub) add(`app.${sub}`, file)
      else wholeApp = true
    }
    // Under useTranslations('app') (and helpers handed that `t`) a key path starts with the subtree:
    // 'workspace.title', `photos.${x}`, wherever the string sits. A bare subtree name counts only as
    // the key of a call (t('sizes'), t.raw('sizes')) in a file that reads all of app: as a type
    // (Pick<Props, 'photos'>) or a value in a label map (wait: 'wait') it is not a key into app.
    // Bare leaf keys can also be chosen by a conditional, e.g. t(many ? 'creditsPerSet' : 'creditsUnit').
    for (const sub of APP_KEYS) {
      if (new RegExp(`['"\`]${sub}\\.`).test(text) || (wholeApp && new RegExp(`(?:\\(|\\?|\\?[^?:{}()]*:)\\s*['"\`]${sub}(['"\`]|\\$\\{)`).test(text))) add(`app.${sub}`, file)
    }
  }
  return keys
}

// ---------------------------------------------------------------------------------------------
// The routes: each segment file with the layouts above it.

type Segment = { file: string; provides: string[] }

function provides(file: string): string[] {
  const text = withoutComments(readFileSync(file, 'utf8'))
  const keys: string[] = []
  for (const match of text.matchAll(/ROUTE_MESSAGES\.(\w+)/g)) keys.push(...(ROUTE_MESSAGES[match[1] as keyof typeof ROUTE_MESSAGES] ?? [`unknown set ${match[1]}`]))
  return keys
}

function segmentsIn(dir: string, layouts: Segment[]): Segment[][] {
  const layoutFile = join(dir, 'layout.tsx')
  const above = existsSync(layoutFile) ? [...layouts, { file: layoutFile, provides: provides(layoutFile) }] : layouts
  const chains: Segment[][] = [above]
  for (const name of SEGMENT_FILES) {
    const file = join(dir, name)
    if (name !== 'layout.tsx' && existsSync(file)) chains.push([...above, { file, provides: provides(file) }])
  }
  for (const name of readdirSync(dir)) if (statSync(join(dir, name)).isDirectory()) chains.push(...segmentsIn(join(dir, name), above))
  return chains
}

const chains = [
  ...segmentsIn(ROOT, []),
  // No [locale] layout above these: they hand out their own messages.
  ...['app/global-not-found.tsx', 'app/global-error.tsx'].map((path) => [{ file: join(SRC, path), provides: provides(join(SRC, path)) }]),
]

const covered = (given: ReadonlySet<string>, key: string) => given.has(key) || given.has(key.split('.')[0]!)

type Gap = { route: string; key: string; files: string[] }

const keysBySegment = new Map<string, Map<string, string[]>>()
const keysOf = (file: string) => keysBySegment.get(file) ?? keysBySegment.set(file, readKeys(clientFiles([file]))).get(file)!

// Each segment's own client code must be covered by the nearest provider: its own, or else the one
// of the closest segment above it that has one (a nested provider replaces its parent's).
function gaps(): Gap[] {
  const found: Gap[] = []
  const checked = new Set<string>()
  for (const chain of chains) {
    let given = new Set<string>()
    for (const segment of chain) {
      if (segment.provides.length > 0) given = new Set(segment.provides)
      // Each segment has one layout chain, even when dozens of pages share it.
      if (checked.has(segment.file)) continue
      checked.add(segment.file)
      for (const [key, files] of keysOf(segment.file)) {
        if (!covered(given, key)) found.push({ route: relative(SRC, segment.file), key, files: [...new Set(files)] })
      }
    }
  }
  return found
}

// ---------------------------------------------------------------------------------------------

vi.mock('next/root-params', () => ({ locale: async () => undefined }))
// Tests resolve next-intl to its client build, where getRequestConfig throws; it only wraps the function.
vi.mock('next-intl/server', async (original) => ({ ...(await original<object>()), getRequestConfig: (fn: unknown) => fn }))

describe('client messages per route', () => {
  it('walks every route segment, the lazy dialogs included (sanity)', () => {
    const routes = chains.map((chain) => relative(SRC, chain.at(-1)!.file))
    for (const route of ['app/[locale]/(marketing)/page.tsx', 'app/[locale]/(marketing)/pricing/page.tsx', 'app/[locale]/(auth)/login/page.tsx', 'app/[locale]/(app)/generate/page.tsx', 'app/[locale]/(app)/admin/layout.tsx', 'app/[locale]/(marketing)/not-found.tsx', 'app/[locale]/(marketing)/error.tsx', 'app/global-not-found.tsx']) {
      expect(routes).toContain(route)
    }
    const home = [...clientFiles([join(ROOT, '(marketing)/page.tsx')]).keys()]
    expect(home).toContain('modules/image/home/home-generator.tsx')
    expect(home).toContain('core/billing/paywall/paywall-sheet.tsx')
    expect([...clientFiles([join(ROOT, '(auth)/login/page.tsx')]).keys()]).toContain('core/auth/ui/login-form.tsx')
  })

  it('follows lazy app components and both credit labels in the size picker', () => {
    const create = clientFiles([join(ROOT, '(app)/generate/page.tsx')])
    expect(create.has('modules/image/matrix/batch-dialog.tsx')).toBe(true)
    expect(create.has('modules/image/workspace/photo-crop.tsx')).toBe(true)
    const keys = keysOf(join(ROOT, '(app)/generate/page.tsx'))
    for (const key of ['app.creditsUnit', 'app.creditsPerSet']) expect(keys.get(key)).toContain('modules/image/workspace/option-pickers.tsx')
    expect(clientFiles([join(ROOT, '(app)/photos/layout.tsx')]).has('modules/image/photos/viewer/work-viewer.tsx')).toBe(true)
  }, 60_000)

  it('every key a route\'s client code reads is handed to it', () => {
    expect(gaps()).toEqual([])
  }, 60_000)

  // The check credits a segment's whole client code to its set, so everything the segment renders
  // must be inside it: every JSX return of the default export starts with <ClientMessages>.
  it('a segment with a set renders every branch inside it', () => {
    const offenders: string[] = []
    for (const segment of new Map(chains.flat().map((item) => [item.file, item])).values()) {
      // A document (the root layout, global-not-found) has its provider inside <body>, around it all.
      if (segment.provides.length === 0) continue
      const text = withoutComments(readFileSync(segment.file, 'utf8'))
      const body = text.slice(text.indexOf('export default'))
      for (const match of body.matchAll(/return\s*\(?\s*<([\w.]*)/g)) if (!['ClientMessages', 'NextIntlClientProvider', 'html'].includes(match[1]!)) offenders.push(`${relative(SRC, segment.file)}: <${match[1]}>`)
    }
    expect(offenders).toEqual([])
  })

  it('every listed key exists in both languages', () => {
    for (const locale of LOCALES) {
      for (const [set, keys] of Object.entries(ROUTE_MESSAGES)) {
        for (const key of keys) expect(Object.keys(pickMessages(messages[locale], [key])), `${locale} ${set}: ${key}`).not.toHaveLength(0)
      }
    }
  })

  // The walk reads namespaces as written: one it cannot read (none, or computed) would slip past it,
  // and so would code reading the whole catalogue.
  it('client code names its namespaces literally and never reads all messages', { timeout: 60_000 }, () => {
    const offenders: string[] = []
    const files = clientFiles([...new Set(chains.flat().map((segment) => segment.file))])
    for (const [file, text] of files) {
      for (const match of text.matchAll(/useTranslations\(([^)]*)\)/g)) if (!/^\s*(['"])[A-Za-z0-9_.]+\1\s*$/.test(match[1]!)) offenders.push(`${file}: useTranslations(${match[1]})`)
      if (/\buseMessages\(/.test(text)) offenders.push(`${file}: useMessages`)
      if (/\buseTranslations\s+as\b/.test(text)) offenders.push(`${file}: useTranslations renamed`)
    }
    expect(offenders).toEqual([])
  })
})

describe('client message sizes', () => {
  it('keeps the app catalogue split even on the largest routes', () => {
    for (const keys of Object.values(ROUTE_MESSAGES)) expect(keys).not.toContain('app')
    for (const locale of LOCALES) {
      const size = (data: unknown) => Buffer.byteLength(JSON.stringify(data))
      const all = messages[locale]
      const shell = size(pickMessages(all, ROUTE_MESSAGES.appShell))
      for (const page of ['create', 'photos', 'account'] as const) {
        expect(shell + size(pickMessages(all, ROUTE_MESSAGES[page]))).toBeLessThan(size(clientMessages(all)))
      }
    }
  })

  it('the 404 and sign-in pages get far less than the home page, which gets less than the full catalogue', () => {
    const size = (keys: readonly string[]) => JSON.stringify(pickMessages(messages.zh, keys)).length
    expect(size(ROUTE_MESSAGES.auth)).toBeLessThan(size(ROUTE_MESSAGES.generator) / 2)
    expect(size(ROUTE_MESSAGES.notFound)).toBeLessThan(size(ROUTE_MESSAGES.generator) / 4)
    expect(size(ROUTE_MESSAGES.generator)).toBeLessThan(JSON.stringify(clientMessages(messages.zh)).length / 2)
  })
})

describe('pickMessages', () => {
  it('picks namespaces and subtrees, and a pick translates as the whole catalogue does', () => {
    const all = messages.en
    const picked = pickMessages(all, ['consent', 'app.signupCodes', 'app.workspace', 'paywall'])
    expect(Object.keys(picked)).toEqual(['consent', 'app', 'paywall'])
    expect(Object.keys(picked.app as object)).toEqual(['signupCodes', 'workspace'])
    expect(picked.paywall).toEqual(all.paywall)
    const t = createTranslator({ locale: 'en', messages: picked as never, namespace: 'app' as never })
    expect(t('workspace.pickSize' as never)).toEqual(createTranslator({ locale: 'en', messages: all as never, namespace: 'app' as never })('workspace.pickSize' as never))
  })

  it('refuses a server-only namespace', () => {
    for (const ns of SERVER_ONLY_NAMESPACES) expect(() => pickMessages(messages.en, [ns])).toThrow()
  })
})

// The messages the app really has: site/i18n/request.ts merges more than the JSON files (the
// affiliate agreement), so check the server-only rule against its output, not loadMessages().
describe('messages from the request config', () => {
  it('no provider hands the client a server-only namespace', async () => {
    const { default: requestConfig } = await import('@/site/i18n/request')
    for (const locale of LOCALES) {
      const config = await requestConfig({ locale, requestLocale: Promise.resolve(locale) })
      const all = config.messages as Record<string, unknown>
      // Whatever the config adds beyond the JSON files must be listed as server-only (or be
      // deliberately handed to the client by changing this test).
      const extra = Object.keys(all).filter((ns) => !(ns in messages[locale]))
      expect(extra.every((ns) => (SERVER_ONLY_NAMESPACES as readonly string[]).includes(ns))).toBe(true)
      for (const ns of SERVER_ONLY_NAMESPACES) expect(clientMessages(all)).not.toHaveProperty(ns)
      for (const keys of Object.values(ROUTE_MESSAGES)) for (const ns of SERVER_ONLY_NAMESPACES) expect(pickMessages(all, keys)).not.toHaveProperty(ns)
    }
  })
})
