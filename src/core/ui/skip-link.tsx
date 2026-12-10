import { useTranslations } from 'next-intl'

const MAIN_ID = 'main'

// The first Tab stop of every page with the site's stylesheet (WCAG 2.4.1): hidden until it has
// focus. Server components only. Each layout renders it, not the root one: the root error and
// not-found screens load no stylesheet, where it would be a stray line of text.
export function SkipLink() {
  const t = useTranslations('a11y')
  return (
    <a href={`#${MAIN_ID}`} className="skip-link">
      {t('skip')}
    </a>
  )
}

// Where it lands: put it first inside <main>. It takes the focus (so the link hides) and Tab
// carries on from it. An element of its own, not tabindex on <main>, which would give <main> the
// focus on every click inside it. Fixed, so landing never scrolls the page under a sticky header.
export function SkipTarget() {
  return <span id={MAIN_ID} tabIndex={-1} className="fixed top-0 outline-0" />
}
