// While the WeChat guide holds the buy link in the address bar, a signed-in buyer's hand-off sits in
// its query (?handoff=, core/auth/handoff/link.ts). Every same-origin request the page makes would
// send that whole address as Referer: the keepalive /api/vitals and PostHog's $pageleave (whose
// /ingest rewrite forwards the header upstream) when 「在浏览器打开」 sends the page to the
// background, and any RSC or API request. So, for as long as the guide is shown, the page sends its
// origin only. Not "no-referrer": that makes the browser send `Origin: null` on POSTs, which fails
// origin checks (server actions among them).
const HELD = "origin"
// What the page uses otherwise: no meta tag and no Referrer-Policy header, so the browser's default.
const DEFAULT = "strict-origin-when-cross-origin"

type Head = Pick<Document, "createElement" | "head">

// Returns the undo. Removing the tag alone would not restore the policy (HTML sets it when such a
// tag is inserted or its content changes, never on removal), so the undo sets the default first.
export function quietReferrer(doc: Head | undefined = globalThis.document): () => void {
  if (!doc?.head) return () => {}
  const meta = doc.createElement("meta")
  meta.name = "referrer"
  meta.content = HELD
  doc.head.appendChild(meta)
  return () => {
    meta.content = DEFAULT
    meta.remove()
  }
}
