'use client'

import { useSearchParams } from 'next/navigation'
import { useCallback, type ReactNode } from 'react'

import { Dialog, DialogContent, DialogTitle } from '@/core/ui/dialog'

import { USERS_COPY } from './copy'
import { DialogBoundary } from './dialog-boundary'
import { browserHistory, closeUser, selectUserTab } from './dialog-history'
import { JOB_PARAM, TAB_PARAM, USER_PARAM, userTabFrom, type UserTab } from './dialog-url'
import { UserDetailDialog, type UserDialogActions } from './user-detail-dialog'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Props = { actions: UserDialogActions; stripeLive: boolean }

// Mounted once in the admin layout: whichever admin page the address is on, ?user=<id> shows
// that user's detail dialog over it (T77). Keyed by the id, so moving to another user (a same-IP
// account) starts a fresh read. ?utab= picks the tab (DESIGN §7.1).
export function UserDialogHost({ actions, stripeLive }: Props) {
  const params = useSearchParams()
  const userId = params.get(USER_PARAM)
  const rawJob = params.get(JOB_PARAM)
  const jobId = rawJob && UUID.test(rawJob) ? rawJob : null
  const tab = userTabFrom(params.get(TAB_PARAM), jobId)
  const close = useCallback(() => closeUser(browserHistory), [])
  const selectTab = (next: UserTab) => selectUserTab(browserHistory, next, jobId)
  if (!userId || !UUID.test(userId)) return null
  return (
    <DialogBoundary key={userId} message={USERS_COPY.dialog.dialogFailed} onClose={close} frame={(fallback) => <FailedFrame onClose={close}>{fallback}</FailedFrame>}>
      <UserDetailDialog userId={userId} jobId={jobId} actions={actions} stripeLive={stripeLive} onClose={close} tab={tab} onTab={selectTab} />
    </DialogBoundary>
  )
}

// The dialog itself failed (its header or an effect): a small dialog says so, over the page.
function FailedFrame({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle className="sr-only">{USERS_COPY.title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  )
}
