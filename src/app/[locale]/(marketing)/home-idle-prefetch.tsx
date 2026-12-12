'use client'

import { useEffect } from 'react'

import { useRouter, type Locale } from '@/core/i18n'

import { scheduleHomePrefetch } from './home-prefetch'

export function HomeIdlePrefetch({ locale }: { locale: Locale }) {
  const router = useRouter()
  useEffect(() => scheduleHomePrefetch(locale, router.prefetch), [locale, router])
  return null
}
