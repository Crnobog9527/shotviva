'use client'

import { useContext, useEffect, useMemo, useRef } from 'react'

import { Button } from '@/core/ui/button'
import { Dialog, DialogContent } from '@/core/ui/dialog'

import type { JobSupportActions } from '../support-ui'
import type { ActionValue } from '../templates/types'
import type { UserDetailData } from '../users/detail-types'
import { DetailTabs } from '../ui/detail-tabs'
import { USERS_COPY } from './copy'
import { DETAIL_COPY } from './detail-copy'
import { USER_TABS, type UserTab } from './dialog-url'
import { useUserDetail, type UserDetailLoader } from './use-user-detail'
import type { UserJobsLoader } from './use-user-jobs'
import { UserActions, type UserAdminActions } from './user-actions'
import { USER_TABS_PREFIX, UserDetailView } from './user-detail'
import { UserDialogHeader } from './user-dialog-header'
import { LabelSaver } from './user-identity'

const TABS = USER_TABS.map((id) => ({ id, label: DETAIL_COPY.tabs[id] }))

const COPY = USERS_COPY.dialog

export type UserDialogActions = { load: UserDetailLoader; user: UserAdminActions; jobs: JobSupportActions; history: UserJobsLoader }

type Props = {
  userId: string
  jobId: string | null
  actions: UserDialogActions
  stripeLive: boolean
  onClose: () => void
  // The tab in the address (?utab=), and how to move to another.
  tab: UserTab
  onTab: (tab: UserTab) => void
}

// Runs an action and, when it worked, reads the dialog again (the server action already
// refreshed the page behind it).
function reloading<I, T>(action: (input: I) => Promise<ActionValue<T>>, reload: () => void) {
  return async (input: I) => {
    const result = await action(input)
    if (result.ok) reload()
    return result
  }
}

// The user detail as a dialog over the current admin page (ARCHITECTURE §10.a): a wide panel on
// a computer, the whole screen on a phone. Header and tab row fixed, the tab's panel scrolls.
export function UserDetailDialog({ userId, jobId, actions, stripeLive, onClose, tab, onTab }: Props) {
  const detail = useUserDetail(userId, jobId, actions.load)
  // Another tab starts at its top, not where the last one was scrolled to. A block body: Chrome's
  // scrollTo() now returns a Promise, and an arrow would hand it to React as the cleanup, which
  // throws "is not a function" when the dialog is hidden or unmounted (the whole admin page fell
  // to the error boundary, Owner 2026-12-08).
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    body.current?.scrollTo({ top: 0 })
  }, [tab])
  const { reload } = detail
  const userActions = useMemo<UserAdminActions>(
    () => ({
      adjust: reloading(actions.user.adjust, reload),
      ban: reloading(actions.user.ban, reload),
      unban: reloading(actions.user.unban, reload),
      bind: actions.user.bind ? reloading(actions.user.bind, reload) : undefined,
      searchPartners: actions.user.searchPartners,
    }),
    [actions.user, reload],
  )
  const jobActions = useMemo<JobSupportActions>(() => ({ view: actions.jobs.view, compensate: reloading(actions.jobs.compensate, reload) }), [actions.jobs, reload])
  // The layout's note editor, reading the dialog again after a save like the other actions.
  const outerSave = useContext(LabelSaver)
  const saveLabel = useMemo(() => (outerSave ? reloading(outerSave, reload) : null), [outerSave, reload])
  return (
    <LabelSaver.Provider value={saveLabel}>
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="top-0 left-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 p-0 sm:max-w-none md:top-1/2 md:left-1/2 md:h-[calc(100dvh-48px)] md:w-[min(1120px,calc(100%-48px))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-lg md:border"
      >
        <UserDialogHeader userId={userId} data={detail.data} actions={detail.data ? <HeaderActions data={detail.data} actions={userActions} /> : null} />
        {detail.data ? <DetailTabs tabs={TABS} active={tab} onSelect={onTab} label={DETAIL_COPY.tabsLabel} idPrefix={USER_TABS_PREFIX} className="shrink-0 px-2 md:px-4" /> : null}
        <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] md:p-6">
          {detail.data ? (
            <UserDetailView
              data={detail.data}
              actions={userActions}
              support={{ stripeLive, jobActions, history: actions.history, focusJobId: jobId }}
              onLedgerPage={detail.setCursor}
              onCodesPage={detail.setCodesCursor}
              tab={tab}
              onTab={onTab}
            />
          ) : (
            <DialogState missing={detail.missing} failed={detail.failed} onRetry={reload} />
          )}
        </div>
      </DialogContent>
    </Dialog>
    </LabelSaver.Provider>
  )
}

function HeaderActions({ data, actions }: { data: UserDetailData; actions: UserAdminActions }) {
  const { user } = data
  return <UserActions userId={user.id} banned={user.bannedAt !== null} balances={{ free: user.freeCredits, paid: user.credits }} actions={actions} />
}

function DialogState({ missing, failed, onRetry }: { missing: boolean; failed: string | null; onRetry: () => void }) {
  if (missing) return <p className="py-12 text-center text-sm text-muted-foreground">{COPY.missing}</p>
  if (failed) {
    return (
      <div role="alert" className="grid justify-items-center gap-3 py-12 text-sm">
        <p className="text-destructive">{failed}</p>
        <Button size="sm" variant="outline" onClick={onRetry}>
          {COPY.retry}
        </Button>
      </div>
    )
  }
  return (
    <p role="status" className="py-12 text-center text-sm text-muted-foreground">
      {COPY.loading}
    </p>
  )
}
