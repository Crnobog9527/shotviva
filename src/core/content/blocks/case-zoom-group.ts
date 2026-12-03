// What the large view of a case photo shows (case-zoom.tsx), read from the page itself: every
// zoom button of the clicked one's group (a pair, an edit case, the shoot demo) in page order.
// The plate's own picture gives the alt text, the copy already on screen (drawn under the full
// file while it loads) and the shape the view reserves for it.

export type ZoomItem = { src: string; label: string; alt: string; thumb: string; ratio: number | null }
export type ZoomOpen = { items: ZoomItem[]; index: number }

const ZOOM_TRIGGER = '[data-zoom]'
const GROUP = '[data-zoom-group]'

// The first picture of the plate with an alt text: the photo itself, not the phone photo layered
// under a result (alt="") or the reference inset that follows it.
function plateImage(button: HTMLElement): HTMLImageElement | undefined {
  const images = button.parentElement?.querySelectorAll('img') ?? []
  return Array.from(images).find((image) => image.alt !== '')
}

function itemOf(button: HTMLElement): ZoomItem {
  const label = button.dataset.zoomLabel ?? ''
  const image = plateImage(button)
  const loaded = image && image.naturalWidth > 0 && image.naturalHeight > 0
  return {
    src: button.dataset.zoom ?? '',
    label,
    alt: image?.alt || label,
    thumb: image?.currentSrc ?? '',
    ratio: loaded ? image.naturalWidth / image.naturalHeight : null,
  }
}

export function zoomGroupOf(trigger: HTMLElement): ZoomOpen | null {
  const group = trigger.closest(GROUP) ?? trigger.parentElement
  if (!group) return null
  const buttons = Array.from(group.querySelectorAll<HTMLElement>(ZOOM_TRIGGER))
  const index = buttons.indexOf(trigger)
  if (index < 0 || !trigger.dataset.zoom) return null
  return { items: buttons.map(itemOf), index }
}
