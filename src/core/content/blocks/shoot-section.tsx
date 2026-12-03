import { SiteImage as Image } from '@/core/ui/site-image'
import { useTranslations } from 'next-intl'

import type { ShootDemo } from '../page-content'
import { coverSizes, phoneSizes } from './phone-sizes'
import { ZoomButton } from './zoom-button'

// The phone photo and the results: half the row on a phone (the first result takes the whole row,
// square), a third from 768, 236 px from 1024 (five columns with the arrow's).
const RESULT_SIZES = `(min-width: 1024px) 236px, (min-width: 768px) 33vw, ${phoneSizes(50)}`
const FIRST_SIZES = `(min-width: 1024px) 236px, (min-width: 768px) 33vw, ${phoneSizes(100)}`

// "One phone photo → a full shoot" (ARCHITECTURE §13 item 2): the phone snapshot as large as a
// result, the three results from three templates, and the two-line bill under them when the
// demo has one. Every photo opens the large view, the four together (case-zoom.tsx).
export function ShootSection({ shoot }: { shoot: ShootDemo }) {
  const t = useTranslations('marketing.zoom')
  const { phone, bill } = shoot
  return (
    <section className="mk-block mk-reveal" id="shoot" aria-labelledby="shoot-h">
      <h2 className="mk-h2 mk-hot" id="shoot-h">
        {shoot.heading.lead}
        <em>{shoot.heading.emphasis}</em>
      </h2>
      <p className="mk-intro">{shoot.intro}</p>
      <div className="mk-shoot" data-zoom-group="">
        <figure className="mk-src">
          <div className="mk-phone mk-lift">
            <Image className="mk-zoom" src={phone.image.src} alt={phone.image.alt} width={phone.image.width} height={phone.image.height} sizes={coverSizes(RESULT_SIZES, phone.image)} />
            <ZoomButton image={phone.image} label={t('phone')} />
            <span className="mk-file" aria-hidden>
              {phone.file}
            </span>
          </div>
          <figcaption className="mk-src-meta">
            <span className="sr-only">{phone.file}. </span>
            <p>{phone.caption}</p>
          </figcaption>
        </figure>
        <div className="mk-develop" aria-hidden>
          <span className="mk-line" />
          <svg className="mk-arrow" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 20h31M26 11l9 9-9 9" />
          </svg>
          <span className="mk-lbl">{shoot.arrow}</span>
        </div>
        <ol className="mk-outs">
          {shoot.results.map((result, at) => (
            <li key={result.title} className="mk-lift">
              <Image className="mk-zoom" src={result.image.src} alt={result.image.alt} width={result.image.width} height={result.image.height} sizes={coverSizes(at === 0 ? FIRST_SIZES : RESULT_SIZES, result.image)} />
              <ZoomButton image={result.image} label={result.title} />
              <span className="mk-out-cap">
                <b>{result.title}</b>
                <small>{result.template}</small>
              </span>
            </li>
          ))}
        </ol>
        {bill ? (
          <>
            <div className="mk-bill">
              <div className="mk-them">
                <span className="mk-who">{bill.photographer.who}</span>
                <p className="mk-amt">{bill.photographer.amount}</p>
                <small>{bill.photographer.note}</small>
              </div>
              <div className="mk-us">
                <span className="mk-who">{bill.site.who}</span>
                <p className="mk-amt">{bill.site.amount}</p>
                <small>{bill.site.note}</small>
              </div>
            </div>
            <p className="mk-bill-line">{bill.line}</p>
          </>
        ) : null}
      </div>
    </section>
  )
}
