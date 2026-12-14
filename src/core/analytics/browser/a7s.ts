// The browser half of A7s (config.ts): custom events and the visitor id. The tag in <head> loads
// the script and counts page views on its own; nothing here sends a page view. The queue stub is
// in the HTML before any of this runs, so calls made before the script has loaded are kept, and a
// blocked script never breaks the page (every call is guarded).

import { localeOfPath } from '../../i18n/paths'
import {
  A7S_SIGNUP_COOKIE,
  A7S_STORAGE_KEY,
  a7sProps,
  isA7sEvent,
  type A7sProps,
} from '../a7s/config'

type A7s = (name: string, props?: A7sProps) => void

const a7sOf = (win: Window): A7s | undefined => (win as Window & { a7s?: A7s }).a7s

// One custom event of the approved plan; any other name is ignored. The caller has checked
// consent; the head filter checks it again, with the host and the page.
export function a7sEvent(name: string, props: Record<string, unknown> = {}): void {
  if (!isA7sEvent(name)) return
  try {
    a7sOf(window)?.(name, a7sProps(props, { locale: localeOfPath(window.location.pathname) }))
  } catch {
    // Analytics never breaks the page.
  }
}

// What A7s keeps in this browser (its visitor id): removed where cookies are not allowed.
export function clearA7sStorage(storages: Storage[]): void {
  for (const storage of storages) storage.removeItem(A7S_STORAGE_KEY)
}

function readCookie(doc: Document, name: string): string | null {
  const pair = doc.cookie.split(/;\s*/).find((part) => part.startsWith(`${name}=`))
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : null
}

// A first sign-in the server marked (first-sign-in.ts): sent once as `signup` (with the collection
// link it came from, for the admin's 合集 block), and the mark
// removed either way, so a reload never counts it again.
export function consumeSignupMark(send: boolean, doc: Document = document): void {
  const mark = readCookie(doc, A7S_SIGNUP_COOKIE)
  if (mark === null) return
  doc.cookie = `${A7S_SIGNUP_COOKIE}=; max-age=0; path=/`
  if (!send) return
  // `method` or `method.collection` (first-sign-in.ts markSignupForA7s).
  const [, kind, collection] = /^([a-z_]{1,32})(?:\.([a-z0-9]{12}))?$/.exec(mark) ?? []
  a7sEvent('signup', { ...(kind && { method: kind }), ...(collection && { share_collection_id: collection }) })
}
