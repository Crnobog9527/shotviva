'use client'

import { useEffect, useState } from 'react'

// The last value one of the promises settled with (wrapped, so a settled null is kept too).
export type Held<T> = { value: T } | null

// What to show for `value` given the last promise that settled: a plain value as it is; for a
// promise, the last settled value, even one from an earlier promise. router.refresh() (each time
// a photo settles or is retried, GenerationRunner) streams the page's parts again as new
// promises; going back to null until they landed unmounted every dialog hanging off them, Batch
// create's results included (a flash, the chosen grouping and scroll lost, 2026-12-09). Null
// only before the first one lands.
export function shownValue<T>(value: T | Promise<T>, held: Held<T>): T | null {
  if (!(value instanceof Promise)) return value
  return held ? held.value : null
}

// The value, or null while its first promise is on its way (a rejected one keeps what was shown:
// the page's own error handling, a redirect to sign-in, takes over). For parts a page streams
// after its grid. A later promise replaces the value when it lands, with no null in between.
export function useSettled<T>(value: T | Promise<T>): T | null {
  const [held, setHeld] = useState<Held<T>>(null)
  useEffect(() => {
    if (!(value instanceof Promise)) return
    let live = true
    value.then((result) => live && setHeld({ value: result }), () => undefined)
    return () => {
      live = false
    }
  }, [value])
  return shownValue(value, held)
}
