'use client'

import { useEffect } from 'react'

import { forgetAllOpened } from '../paywall/opened-checkouts'

// Rendered on /checkout after a payment: the paywall's remembered Waffo pages are spent.
export function ForgetOpenedCheckouts() {
  useEffect(() => forgetAllOpened(), [])
  return null
}
