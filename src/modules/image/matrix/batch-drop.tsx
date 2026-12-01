'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'

import { MAX_UPLOAD_BYTES } from '@/core/storage/rules'
import { cn } from '@/core/ui/cn'

import { carriesFiles, sortDropped } from '../workspace/drop-files'

type Props = { room: number; max: number; onAdd(files: File[]): void; children: ReactNode }

// Batch create's photos panel takes files dragged in from the computer (desktop only; a touch
// screen never fires these). The accepted files go to the same intake as "Choose photos from
// gallery" (onAdd = usePhotoBatch.add), so the upload, the dedup and the plan's count are not
// done twice; here only the files that can never upload are named and left out.
export function BatchDrop({ room, max, onAdd, children }: Props) {
  const t = useTranslations('app.matrix')
  const [over, setOver] = useState(false)
  const [notes, setNotes] = useState<string[]>([])
  // dragenter/dragleave also fire for every child, so count them to know when the drag truly left.
  const depth = useRef(0)

  useEffect(() => {
    if (notes.length === 0) return
    const timer = setTimeout(() => setNotes([]), 8000)
    return () => clearTimeout(timer)
  }, [notes])

  const enter = (event: DragEvent) => {
    if (!carriesFiles(event.dataTransfer.types)) return
    depth.current += 1
    setOver(true)
  }
  const leave = (event: DragEvent) => {
    if (!carriesFiles(event.dataTransfer.types)) return
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setOver(false)
  }
  const hover = (event: DragEvent) => {
    if (!carriesFiles(event.dataTransfer.types)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  // Capture, so the empty zone's own older drop handler does not add the same files a second time.
  const drop = (event: DragEvent) => {
    if (!carriesFiles(event.dataTransfer.types)) return
    event.preventDefault()
    event.stopPropagation()
    depth.current = 0
    setOver(false)
    const sorted = sortDropped(Array.from(event.dataTransfer.files), room)
    const next: string[] = []
    if (sorted.wrongType) next.push(t('dropWrongType', { count: sorted.wrongType }))
    if (sorted.tooLarge) next.push(t('dropTooLarge', { count: sorted.tooLarge, mb: MAX_UPLOAD_BYTES / 1024 / 1024 }))
    if (sorted.over) next.push(t('dropOver', { count: sorted.over, max }))
    setNotes(next)
    if (sorted.accepted.length) onAdd(sorted.accepted)
  }

  return (
    <div onDragEnter={enter} onDragLeave={leave} onDragOver={hover} onDropCapture={drop} className="relative">
      {children}
      {over ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-panel bg-background/80 shadow-[inset_0_0_0_2px_var(--primary)]">
          <b className="text-body font-semibold text-primary">{t('dropHint')}</b>
        </div>
      ) : null}
      <ul role="status" className={cn('grid gap-1 text-caption leading-[1.4] text-destructive', notes.length && 'mt-2')}>
        {notes.map((note) => <li key={note}>{note}</li>)}
      </ul>
    </div>
  )
}
