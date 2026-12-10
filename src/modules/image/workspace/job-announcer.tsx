'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef } from 'react'

import type { TrackedJob } from '../generation/job-model'

// The workspace's one photo, read out as it moves: waiting for a slot, generating, ready or failed
// (WCAG 4.1.3). The views swap as the job settles, so the region lives beside them and stays
// mounted. It is drawn empty and filled after mounting: a screen reader announces a polite region's
// changes, not the text it was first drawn with, so a page that opens on a developing photo still
// says so.
export function JobAnnouncer({ job }: { job: TrackedJob | null }) {
  const t = useTranslations('app.workspace')
  const region = useRef<HTMLParagraphElement>(null)
  const key = job ? MESSAGE[job.status] : null
  const text = key ? t(key) : ''
  useEffect(() => {
    if (region.current) region.current.textContent = text
  }, [text])
  return <p ref={region} className="sr-only" aria-live="polite" aria-atomic="true" />
}

const MESSAGE = {
  queued: 'waitingSlot',
  running: 'generating',
  succeeded: 'readyTitle',
  failed: 'failTitle',
} as const satisfies Record<TrackedJob['status'], string>
