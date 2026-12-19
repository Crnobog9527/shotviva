import { afterEach, expect, it, vi } from 'vitest'

import { stepPhoto } from './photo-navigation'

afterEach(() => vi.unstubAllGlobals())

it.each([1, -1])('keeps keyboard navigation at the edge when stepping by %i', (by) => {
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
  const track = { clientWidth: 400, focus: vi.fn(), scrollTo: vi.fn() }
  const edge = stepPhoto(track, 1, 3, by)
  expect(edge).toBe(1 + by)
  expect(track.focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true })

  expect(stepPhoto(track, edge, 3, by)).toBe(edge)
  expect(track.scrollTo).toHaveBeenCalledTimes(1)
  expect(stepPhoto(track, edge, 3, -by)).toBe(1)
  expect(track.scrollTo).toHaveBeenLastCalledWith({ left: 400, behavior: 'smooth' })
  expect(track.focus).toHaveBeenCalledTimes(1)
})
