// Message namespaces that stay on the server: no client provider ever hands them out. `adminEntry`
// labels the way into /admin, which only admins are shown and which a normal user's page must not
// carry at all (ARCHITECTURE §10, spec #186), not even as an unused string in the serialized
// messages. Affiliate pages translate on the server too, and so does the public gallery (T108),
// so its text adds nothing to any other page.
export const SERVER_ONLY_NAMESPACES = ['adminEntry', 'affiliate', 'affiliateAgreement', 'gallery', 'share', 'templateShare', 'blog', 'workShare', 'a11y'] as const

type Messages = Record<string, unknown>

const isObject = (value: unknown): value is Messages => typeof value === 'object' && value !== null && !Array.isArray(value)

const without = <T extends Messages>(messages: T, keys: readonly string[]): Partial<T> =>
  Object.fromEntries(Object.entries(messages).filter(([key]) => !keys.includes(key))) as Partial<T>

// Full client catalogue for size comparisons and server-only exclusion tests.
export function clientMessages<T extends Messages>(messages: T): Partial<T> {
  return without(messages, SERVER_ONLY_NAMESPACES)
}

// Only the given keys: a namespace ('paywall') or a subtree inside one ('app.workspace'). Each
// route segment hands its client components just what they read (app/[locale]/client-message-keys.ts),
// so a page's HTML and every navigation's RSC payload carry that and not the whole catalogue.
// A key the messages lack is skipped (route-messages.test.ts checks every listed key exists).
export function pickMessages(messages: Messages, keys: readonly string[]): Messages {
  const picked: Messages = {}
  for (const key of keys) {
    const path = key.split('.')
    if ((SERVER_ONLY_NAMESPACES as readonly string[]).includes(path[0]!)) throw new Error(`${key} is a server-only namespace`)
    let from: unknown = messages
    for (const part of path) from = isObject(from) ? from[part] : undefined
    if (from === undefined) continue
    let into = picked
    for (const part of path.slice(0, -1)) into = (isObject(into[part]) ? into[part] : (into[part] = {})) as Messages
    into[path.at(-1)!] = from
  }
  return picked
}
