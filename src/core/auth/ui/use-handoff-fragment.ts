'use client'

import { useCallback, useEffect, useState } from 'react'

import { handoffFromHash } from '../handoff/link'

// /login's WeChat hand-off reference (#h=…, core/auth/handoff/link.ts), read once after hydration
// (the page stays static) and taken out of the address at once, so a reload, a shared screenshot
// or anything reading location later no longer has it. `leave` goes back to the ordinary form;
// `expired` then says why; `left` says a hand-off was open (its account signs in by phone).
export function useHandoffFragment() {
  const [token, setToken] = useState<string | null>(null)
  const [expired, setExpired] = useState(false)
  const [left, setLeft] = useState(false)
  useEffect(() => {
    const found = handoffFromHash(window.location.hash)
    if (!found) return
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`)
    // After this effect: the static page's form is what hydration matched. Not cancelled on
    // cleanup: the address no longer holds it, so a second run (Strict Mode) would not find it.
    void Promise.resolve().then(() => setToken(found))
  }, [])
  const leave = useCallback((wasExpired: boolean) => {
    setToken(null)
    setExpired(wasExpired)
    setLeft(true)
  }, [])
  return { token, expired, left, leave }
}
