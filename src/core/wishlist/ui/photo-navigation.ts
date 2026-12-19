type Track = Pick<HTMLDivElement, 'clientWidth' | 'focus' | 'scrollTo'>

export function stepPhoto(track: Track, index: number, count: number, by: number) {
  const to = index + by
  if (to < 0 || to >= count) return index
  // The focused arrow becomes disabled at the edge. Keep the next keydown inside the viewer.
  if (to === 0 || to === count - 1) track.focus({ preventScroll: true })
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  track.scrollTo({ left: to * track.clientWidth, behavior: reduce ? 'auto' : 'smooth' })
  return to
}
