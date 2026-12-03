import { useTranslations } from 'next-intl'

import type { ImageRef } from '../page-content'

// The way into the large view of a case photo (case-zoom.tsx): a transparent button over its
// plate, so a tap anywhere on the photo opens it and the keyboard reaches it in reading order.
// Server markup only; the page's one CaseZoom listener opens the view. `label` is the photo's
// short name in the view's switch (Phone photo, AI, Before, a template's name); the photos of one
// pair or demo are found through the nearest [data-zoom-group].
export function ZoomButton({ image, label }: { image: ImageRef; label: string }) {
  const t = useTranslations('marketing.zoom')
  return <button type="button" className="mk-zbtn" data-zoom={image.src} data-zoom-label={label} aria-label={t('open', { label })} />
}
