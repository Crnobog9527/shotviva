// A7s (https://a7s.ai): the site's web analytics since 2026-12-14, in place of PVUV.ai. The tag
// sits once in the root layout's <head> (head.tsx); the script counts page views itself, so no
// code here ever sends one. Shared by the head, the browser helpers and the server reporting.

// The site key is public: it is printed in every page's HTML.
export const A7S_SITE = 's_x3zvveai'
export const A7S_ORIGIN = 'https://a7s.ai'
export const A7S_SCRIPT_SRC = `${A7S_ORIGIN}/js/a7s-quality-privacy.js`

// Only the production hosts report: previews and the test sites load the same tag and send nothing.
export const A7S_HOSTS = ['shotviva.com', 'www.shotviva.com'] as const

// Pages that are never counted as page views: /admin and the signed-in app (proxy-gates.ts
// SIGNED_IN), in English and under /zh; /join holds org invite links, whose path is a credential.
// A custom event fired on one of them (sign-up, a photo, checkout) is kept, with its address cut
// to the section (/generate/<id> → /generate).
export const PRIVATE_ROOTS = ['/admin', '/account', '/checkout', '/generate', '/photos', '/posters', '/wishlist', '/reset/update', '/connect', '/join'] as const

// Public pages whose last segment is an id: shown as :id in A7s (data-mask-paths).
const MASKED = ['/g/:id', '/s/t/:id', '/s/w/:id']
export const A7S_MASK_PATHS = [...MASKED, ...MASKED.map((path) => `/zh${path}`)].join(',')

// What the browser keeps for A7s: its visitor id in localStorage.
export const A7S_STORAGE_KEY = 'a7s_vid'
// Set by the server on a first sign-in, read once by the next page: the sign-up happens on the
// server, A7s takes custom events from the browser only.
export const A7S_SIGNUP_COOKIE = 'sv_a7s_signup'

// The custom events A7s gets (the approved plan, 2026-12-14): names as in the event dictionary.
export const A7S_EVENTS = [
  'signup',
  'generate',
  'upload',
  'template_view',
  'paywall_view',
  'checkout_start',
  'template_share_open',
  'template_share_signup_start',
  'template_collection_open',
  'template_collection_signup_start',
  'contact_sales_click',
  'business_inquiry_submit',
] as const
export type A7sEventName = (typeof A7S_EVENTS)[number]
export const isA7sEvent = (name: string): name is A7sEventName => (A7S_EVENTS as readonly string[]).includes(name)

export type A7sProps = Record<string, string | number | boolean>

const MAX_PROPS = 16
const MAX_STRING = 256

// The dictionary's validated properties as A7s takes them: at most 16 flat strings, numbers and
// booleans. Arrays become comma lists, records `key:value` pairs; null and undefined are left out.
export function a7sProps(props: Record<string, unknown>, extra: A7sProps = {}): A7sProps {
  const out: A7sProps = {}
  for (const [key, value] of Object.entries({ ...props, ...extra })) {
    const flat = flatValue(value)
    if (flat !== null && flat !== '') out[key] = flat
    if (Object.keys(out).length >= MAX_PROPS) break
  }
  return out
}

function flatValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') return value.slice(0, MAX_STRING)
  if (Array.isArray(value)) return value.map(String).join(',').slice(0, MAX_STRING)
  if (typeof value === 'object') return Object.entries(value).map(([key, v]) => `${key}:${String(v)}`).join(',').slice(0, MAX_STRING)
  return null
}

// The consent rule of consent/decision.ts cookiesAllowed, read the way the head script can:
// the answer in localStorage wins (its cookie copy when storage cannot be read, consent/store.ts
// chooseConsent writes both), else the region cookie the proxy set ("open" outside Europe).
export const CONSENT_KEY_NAME = 'sv_analytics_consent'
export const REGION_COOKIE_NAME = 'sv_analytics_region'

export const A7S_FILTER = 'shotvivaA7sFilter'

// window.shotvivaA7sFilter, the tag's data-before-send: runs synchronously before every event the
// script sends. No event leaves a non-production host or a visitor whose cookies are not allowed
// (and their stored visitor id is removed); a page view of a private page is dropped, a custom
// event on one keeps only the section's address. Any error cancels the event.
export function a7sFilterSource(): string {
  const roots = JSON.stringify(PRIVATE_ROOTS)
  const hosts = JSON.stringify(A7S_HOSTS)
  return `window.${A7S_FILTER}=function(e){try{` +
    `if(${hosts}.indexOf(location.hostname)<0)return null;` +
    `var k=document.cookie.split(/;\\s*/),c=null;try{c=localStorage.getItem(${JSON.stringify(CONSENT_KEY_NAME)})}catch(x){}` +
    `if(c!=='accepted'&&c!=='necessary'){c=k.indexOf(${JSON.stringify(`${CONSENT_KEY_NAME}=accepted`)})>=0?'accepted':k.indexOf(${JSON.stringify(`${CONSENT_KEY_NAME}=necessary`)})>=0?'necessary':null}` +
    `var ok=c==='accepted'||(c!=='necessary'&&k.indexOf(${JSON.stringify(`${REGION_COOKIE_NAME}=open`)})>=0);` +
    `if(!ok){try{localStorage.removeItem(${JSON.stringify(A7S_STORAGE_KEY)})}catch(x){}return null}` +
    `var u=new URL(e.url),m=u.pathname.match(/^(\\/zh)?(\\/.*)?$/),z=(m&&m[1])||'',p=(m&&m[2])||'/',r=${roots};` +
    `for(var i=0;i<r.length;i++){if(p===r[i]||p.indexOf(r[i]+'/')===0){if(e.name==='pageview')return null;e.url=u.origin+z+r[i];return e}}` +
    `return e}catch(x){return null}};`
}
