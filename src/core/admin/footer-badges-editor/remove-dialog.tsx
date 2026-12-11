'use client'

import type { AdminBadgeRow } from '@/core/footer-badges'
import { Button } from '@/core/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/core/ui/dialog'

import { FOOTER_BADGES_COPY } from './copy'

const COPY = FOOTER_BADGES_COPY.confirmRemove

type Props = { target: AdminBadgeRow | null; pending: boolean; onCancel: () => void; onConfirm: (target: AdminBadgeRow) => void }

export function RemoveDialog({ target, pending, onCancel, onConfirm }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{COPY.title}</DialogTitle>
          <DialogDescription>{target ? COPY.body(target.name) : ''}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel} disabled={pending}>
            {COPY.cancel}
          </Button>
          <Button variant="destructive" disabled={pending || target === null} onClick={() => target && onConfirm(target)}>
            {COPY.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
