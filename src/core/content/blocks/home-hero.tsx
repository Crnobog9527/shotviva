import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import type { PageBasics } from '../page-content'
import { HeroScenes } from './hero-scenes'
import { BeforePane, PhotoPair } from './photo-pair'

// "Restyle a Photo, Keep the Subject": the part after the last comma is set in italic (the
// comp's one italic; Chinese pages turn italics off in globals.css).
function Headline({ text }: { text: string }) {
  const at = text.lastIndexOf(', ')
  if (at < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, at + 2)}
      <em>{text.slice(at + 2)}</em>
    </>
  )
}

// One plate of the hero pair: 172 px on a 375 px phone (half of 100vw − the gutters), 320 px
// at 768–1023 (the pair is capped at 640), 268 px from 1024 (the pair takes half the row).
const HERO_PLATE_SIZES = '(min-width: 1024px) 268px, (min-width: 768px) 320px, 50vw'

// `tagline`: one line an A/B experiment's hero option adds under the direct answer (ARCHITECTURE
// §16.5); the H1, subtitle and answer stay the same for every group.
// `zoom`: the pair opens the large view (landing pages, which mount it; not the home page).
type Props = { page: Pick<PageBasics, 'h1' | 'subtitle' | 'answerBlock' | 'hero'>; generator: ReactNode; tagline?: string; zoom?: boolean }

// First screen of the home page and every landing page (ARCHITECTURE §13 item 2, DESIGN §6.9): H1, subtitle and the direct answer in
// the server HTML (建站规格 R5, G1), the phone → AI pair with its caption (R9), then the
// generator. ≥1024 the copy and the pair share a row and the generator bench spans under them.
export function HomeHero({ page, generator, tagline, zoom = false }: Props) {
  const { hero } = page
  const t = useTranslations('marketing.home')
  return (
    <section className="mk-hero">
      <div className="mk-hero-copy">
        <h1>
          <Headline text={page.h1} />
        </h1>
        <p className="mk-lede">{page.subtitle}</p>
        <p className="mk-answer">{page.answerBlock}</p>
        {tagline ? <p className="mk-hero-tagline">{tagline}</p> : null}
      </div>
      {hero.scenes ? (
        <HeroScenes
          scenes={hero.scenes}
          tags={{ phone: t('phone'), ai: t('ai') }}
          sizes={HERO_PLATE_SIZES}
          phonePane={<BeforePane image={hero.before} preload sizes={HERO_PLATE_SIZES} />}
        />
      ) : (
        <figure className="mk-hero-pair">
          <PhotoPair before={hero.before} after={hero.after} size="lg" preload sizes={HERO_PLATE_SIZES} zoom={zoom} />
          <figcaption className="mk-cap">{hero.caption}</figcaption>
        </figure>
      )}
      {generator}
    </section>
  )
}
