'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'

import type { WorkLinks } from '../support/view-work'
import { SUPPORT_COPY } from './copy'
import { UserInputSection } from './user-input-section'

const COPY = SUPPORT_COPY.view

function Figure({ label, url, missing }: { label: string; url: string | null; missing: string }) {
  return (
    <figure className="grid gap-2">
      <figcaption className="text-sm font-medium">{label}</figcaption>
      {url ? (
        <a href={url} target="_blank" rel="noreferrer">
          {/* A 5-minute signed R2 URL: next/image would cache it past its life. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={label} className="max-h-[42vh] w-full rounded-md border border-border object-contain" />
        </a>
      ) : (
        <p className="text-sm text-muted-foreground">{missing}</p>
      )}
    </figure>
  )
}

// The output as the user gets it: a marked work opens on its marked copy, with the clean original one
// tap away and named as admin-only; a clean work says the user got this very file (Owner 2026-12-18).
function OutputFigure({ links }: { links: WorkLinks }) {
  const [showOriginal, setShowOriginal] = useState(false)
  if (!links.mark) return <Figure label={COPY.outputClean} url={links.output} missing={COPY.noOutput} />
  if (!links.output) return <Figure label={COPY.outputMarked(links.mark)} url={null} missing={COPY.noOutput} />
  if (!links.served) {
    return (
      <div className="grid gap-2">
        <p className="text-sm text-muted-foreground">{COPY.servedMissing}</p>
        <Figure label={COPY.originalTab} url={links.output} missing={COPY.noOutput} />
      </div>
    )
  }
  const original = showOriginal
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label={COPY.outputMarked(links.mark)}>
        <Button size="sm" variant={original ? 'outline' : 'default'} aria-pressed={!original} onClick={() => setShowOriginal(false)}>
          {COPY.servedTab}
        </Button>
        <Button size="sm" variant={original ? 'default' : 'outline'} aria-pressed={original} onClick={() => setShowOriginal(true)}>
          {COPY.originalTab}
        </Button>
      </div>
      <Figure label={original ? COPY.originalTab : COPY.outputMarked(links.mark)} url={original ? links.output : links.served} missing={COPY.noOutput} />
    </div>
  )
}

// Both images side by side: the input as uploaded and the output as the user gets it, as signed links only.
export function WorkDialog({ links, onClose }: { links: WorkLinks; onClose: () => void }) {
  const isEdit = links.userInput.isEdit
  const inputMissing = links.inputExpired ? COPY.inputExpired : COPY.noInput
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{COPY.title}</DialogTitle>
          <DialogDescription>{COPY.body}</DialogDescription>
        </DialogHeader>
        {links.deleted ? (
          <p className="text-sm text-muted-foreground">{COPY.deleted}</p>
        ) : (
          <>
            {links.slotCount > 1 ? <p className="text-sm text-muted-foreground">{COPY.slots(links.slotCount)}</p> : null}
            <div className="grid gap-4 md:grid-cols-2">
              {isEdit ? (
                <Figure label={COPY.sourceWork} url={links.sourceWork} missing={COPY.sourceGone} />
              ) : (
                <Figure label={COPY.input} url={links.input} missing={inputMissing} />
              )}
              <OutputFigure key={links.output ?? "none"} links={links} />
            </div>
            <UserInputSection input={links.userInput} />
          </>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {COPY.close}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
