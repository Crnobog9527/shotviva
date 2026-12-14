'use client'

import { useEffect } from 'react'

import type { Locale } from '@/core/i18n'

import { scheduleHomePrefetch } from './home-prefetch'

export function HomeIdlePrefetch({ locale }: { locale: Locale }) {
  useEffect(() => scheduleHomePrefetch(locale), [locale])
  return null
}
