'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'

import { FOOTER_BADGES_COPY } from './copy'
import { FormField } from './form-fields'
import { previewImage, type BadgeForm } from './form-state'

const COPY = FOOTER_BADGES_COPY.form

type Props = {
  isNew: boolean
  initial: BadgeForm
  pending: boolean
  error: string | null
  onCancel: () => void
  onSave: (form: BadgeForm) => void
}

export function BadgeFormDialog({ isNew, initial, pending, error, onCancel, onSave }: Props) {
  const [form, setForm] = useState(initial)
  const set = (patch: Partial<BadgeForm>) => setForm((prev) => ({ ...prev, ...patch }))
  return (
    <Dialog open onOpenChange={(next) => !next && onCancel()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isNew ? COPY.titleNew : COPY.titleEdit}</DialogTitle>
          <DialogDescription>{COPY.description}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 md:grid-cols-2">
          <FormField label={COPY.name} value={form.name} onChange={(name) => set({ name })} />
          <FormField label={COPY.sortOrder} type="number" value={form.sortOrder} onChange={(sortOrder) => set({ sortOrder })} />
          <FormField label={COPY.linkUrl} value={form.linkUrl} onChange={(linkUrl) => set({ linkUrl })} />
          <FormField label={COPY.rel} hint={COPY.relHint} value={form.rel} onChange={(rel) => set({ rel })} />
          <FormField label={COPY.imageUrl} value={form.imageUrl} onChange={(imageUrl) => set({ imageUrl })} />
          <FormField label={COPY.altText} value={form.altText} onChange={(altText) => set({ altText })} />
          <FormField label={COPY.imageWidth} type="number" value={form.imageWidth} onChange={(imageWidth) => set({ imageWidth })} />
          <FormField label={COPY.imageHeight} hint={COPY.sizeHint} type="number" value={form.imageHeight} onChange={(imageHeight) => set({ imageHeight })} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.isEnabled} onChange={(event) => set({ isEnabled: event.target.checked })} />
          {COPY.enabled}
        </label>
        <BadgePreview form={form} />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={pending}>
            {COPY.cancel}
          </Button>
          <Button disabled={pending} onClick={() => onSave(form)}>
            {pending ? COPY.saving : COPY.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// The badge at footer size (40px tall), on the footer's own background.
function BadgePreview({ form }: { form: BadgeForm }) {
  const image = previewImage(form)
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">{COPY.preview}</p>
      <div className="flex min-h-14 items-center rounded-md border border-border px-3">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element -- the directory's own image, as the footer shows it
          <img src={image.src} alt={form.altText} width={image.width} height={image.height} className="h-10 w-auto" />
        ) : (
          <span className="text-sm text-muted-foreground underline">{form.altText || '—'}</span>
        )}
      </div>
    </div>
  )
}
