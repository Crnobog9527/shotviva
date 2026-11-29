import { useTranslations } from 'next-intl'

import { cn } from '@/core/ui/cn'

// Cards, feature cards and series thumbnails drop the tags below md (Owner 2026-11-29): on a phone the
// thumbnails are small and the tags cover the picture. CSS only, so the server HTML is the same. The
// tags are aria-hidden and the image alt already names both halves. The dialog's and drag compare's
// full-size pairs ('pair', 'large') keep them.
// Where the two tags sit: small at the bottom corners of a card's pair, larger at the bottom of a
// dialog's pair, larger at the top of the drag compare (B comp app.css .pair / .compare).
const PLACES = {
  card: { base: 'bottom-2 min-h-6 px-2 max-md:hidden', left: 'left-2', right: 'right-2' },
  pair: { base: 'bottom-3 min-h-7 px-2.5', left: 'left-3', right: 'right-3' },
  large: { base: 'top-3 min-h-7 px-3', left: 'left-3', right: 'right-3' },
  feature: { base: 'top-3 min-h-7 px-2.5 max-md:hidden', left: 'left-3', right: 'right-3' },
  // A series member's thumbnail in the creation panel (about 100px wide): the same two words, small.
  thumb: { base: 'bottom-1 min-h-0 px-1 py-0.5 text-[10px] rounded-[5px] max-md:hidden', left: 'left-1', right: 'right-1' },
} as const

// "Phone" / "AI" on every split, the same two words on cards, the creation dialog and the
// generator (The Always-Visible Split Rule). Hidden from readers: the image alt already says it.
// The dialog's full-size pair spells the phone side out, 「真实手机照」 / "Real phone photo"
// (Owner 2026-11-21: full-size pairs say it; small ones keep the short word).
export function SplitTags({ hidden = false, size = 'card' }: { hidden?: boolean; size?: keyof typeof PLACES }) {
  const t = useTranslations('app.template')
  const place = PLACES[size]
  const base = cn(
    'absolute z-4 inline-flex items-center rounded-tag py-1 text-caption leading-none font-semibold transition-opacity duration-300',
    place.base,
    hidden && 'opacity-0',
  )
  return (
    <>
      <span aria-hidden="true" className={cn(base, 'frost text-photo-ink', place.left)}>
        {t(size === 'pair' ? 'phoneFull' : 'phone')}
      </span>
      <span aria-hidden="true" className={cn(base, 'text-primary-foreground', size === 'card' ? 'bg-[var(--safelight-tag)]' : 'bg-primary', place.right)}>
        {t('ai')}
      </span>
    </>
  )
}
