import type { Metadata } from 'next'

import { ClientMessages } from '@/core/i18n/server'

import { ROUTE_MESSAGES } from '../client-message-keys'
import { HomeContent, homeMetadata } from './home-page'

// The pictures of the home how-to blocks (card-visual.tsx); only this page draws them.
import './explainer.css'
import './hotel-cases.css'

export function generateMetadata(): Promise<Metadata> {
  return homeMetadata()
}

// The home page in the request's language (ARCHITECTURE §17); JSON-LD in the same language.
// An A/B hero option is served from x/hero/[option] at this same address (ARCHITECTURE §16.5).
export default function HomePage() {
  return (
    <ClientMessages keys={ROUTE_MESSAGES.generator}>
      <HomeContent />
    </ClientMessages>
  )
}
