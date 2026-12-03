'use client'

import Link from 'next/link'
import { useEffect } from 'react'

import { captureError } from '@/core/analytics/browser'
import { reportIfStaleBuild } from '@/core/app-update'
import { Button } from '@/core/ui/button'

import { SHELL_COPY } from './copy'

const COPY = SHELL_COPY.error

// A server error reaches the browser as a generic Error whose digest matches the server log.
function digestOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('digest' in error)) return null
  return typeof error.digest === 'string' && error.digest ? error.digest : null
}

// The admin's own error page (DESIGN §7.1.8), in Chinese and inside the shell, so the sidebar
// still works. It says nothing was changed, offers a retry (re-reads the page from the server)
// and shows the digest to quote. Before this an admin page that failed fell through to the
// app's error page, written for customers.
export function AdminError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    captureError(error)
    // A chunk or Server Action of an older build: the new-version banner offers the reload (T90).
    reportIfStaleBuild(error)
  }, [error])
  const digest = digestOf(error)
  return (
    <div role="alert" className="mx-auto grid w-full max-w-xl gap-3 p-4 pt-16 text-center md:p-6 md:pt-24">
      <h1 className="text-xl font-semibold">{COPY.title}</h1>
      <p className="text-sm text-muted-foreground">{COPY.body}</p>
      {digest ? (
        <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {COPY.digest}：{digest}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Button onClick={() => retry()}>{COPY.retry}</Button>
        <Button asChild variant="outline">
          <Link href="/admin">{COPY.home}</Link>
        </Button>
      </div>
    </div>
  )
}
