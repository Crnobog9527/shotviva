'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/core/ui/dialog'
import { Label } from '@/core/ui/label'
import { Textarea } from '@/core/ui/textarea'

import type { AdminTemplate } from '../templates/types'

import type { SeriesOption } from './catalog-groups'
import { bulkCopy } from './copy'
import { unpublishEffects } from './unpublish-effects'

type Props = {
  template: AdminTemplate | null
  // Every live template and the series options, for the consequences listed below.
  templates: readonly AdminTemplate[]
  series: readonly SeriesOption[]
  pending: boolean
  onCancel: () => void
  onConfirm: (reason: string) => void
}

// Unpublishing hides a live template from users, so it needs confirmation and a reason (DESIGN §7).
export function UnpublishDialog({ template, templates, series, pending, onCancel, onConfirm }: Props) {
  const [reason, setReason] = useState('')
  const close = () => {
    setReason('')
    onCancel()
  }
  return (
    <Dialog open={template !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>下架「{template?.name}」？</DialogTitle>
          <DialogDescription>
            下架后用户和伙伴入口都看不到这个模板，可以随时重新上架。
          </DialogDescription>
        </DialogHeader>
        {template ? <Effects template={template} templates={templates} series={series} /> : null}
        <div className="grid gap-2">
          <Label htmlFor="unpublish-reason">下架原因（必填）</Label>
          <Textarea
            id="unpublish-reason"
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={pending}>
            取消
          </Button>
          <Button
            variant="destructive"
            disabled={pending || reason.trim().length === 0}
            onClick={() => {
              onConfirm(reason.trim())
              setReason('')
            }}
          >
            确认下架
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Same consequences as the bulk dialog, with the actual names (data the page already holds).
function Effects({ template, templates, series }: { template: AdminTemplate; templates: readonly AdminTemplate[]; series: readonly SeriesOption[] }) {
  const effects = unpublishEffects(template, templates, series)
  const none = !effects.series && !effects.featured
  return (
    <div className="grid gap-1.5 rounded-md border border-amber-500/40 p-3 text-sm" data-testid="unpublish-effects">
      {none ? <p>{bulkCopy.effectsNone}</p> : (
        <>
          <p className="font-medium">{bulkCopy.effectsTitle}</p>
          <ul className="list-disc pl-5">
            {effects.series ? <li>{bulkCopy.effectSeries(effects.series.nameZh, effects.series.nameEn, effects.series.remaining)}</li> : null}
            {effects.featured ? <li>{bulkCopy.effectFeatured(effects.featured.position, effects.featured.total)}</li> : null}
          </ul>
          <p>{bulkCopy.effectsNoRestore}</p>
        </>
      )}
      <p className="text-muted-foreground text-xs">{bulkCopy.effectsLocale}</p>
    </div>
  )
}
