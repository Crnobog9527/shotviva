import type { FooterBadge } from '../../footer-badges'

type Props = { label: string; badges: readonly FooterBadge[] }

// "Featured on" (ARCHITECTURE §10「页脚徽章」): the directories that list Shotviva, each in the
// markup its own badge code uses (href, rel, image, size), because directories verify by fetching
// the page HTML. Rendered on the server; the images load lazily and keep their box (width and
// height), so the footer neither shifts nor competes with the page's own images.
export function FooterBadges({ label, badges }: Props) {
  if (badges.length === 0) return null
  return (
    <section className="mk-foot-badges" aria-label={label}>
      <p className="mk-foot-badges-label">{label}</p>
      <ul className="mk-foot-badge-list">
        {badges.map((badge) => (
          <li key={badge.id}>
            <a href={badge.href} target="_blank" rel={badge.rel ?? undefined}>
              {badge.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- the directory's own image, as its code embeds it
                <img src={badge.image.src} alt={badge.alt} width={badge.image.width} height={badge.image.height} loading="lazy" decoding="async" />
              ) : (
                badge.alt
              )}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
