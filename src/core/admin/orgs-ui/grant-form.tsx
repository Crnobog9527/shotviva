'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'
import { Input } from '@/core/ui/input'

import { ORGS_COPY as COPY } from '../orgs/copy'
import { CREDITS_COPY } from '../orgs/credits-copy'
import { grantPreview, type GrantKind } from '../orgs/grant-preview'
import type { OrgActionResult, OrgPackage } from '../orgs/types'
import { Card, Field, Outcome, Select } from './fields'
import { GrantConfirm, type GrantDraftFields } from './grant-confirm'
import { useOrgAction } from './use-org-action'

export type GrantAction = (input: unknown) => Promise<OrgActionResult<{ pool: number }>>

const EMPTY = { packageId: '', credits: '', cny: '', reference: '' }

type Props = { orgId: string; orgName: string; pool: number; packages: OrgPackage[]; grant: GrantAction }

// 线下到账 / 后台更正 on the paid pool. The form only gathers the numbers; 「核对并发放」 opens the
// shared confirm dialog with the pool before → after, and the reason typed there is the note
// admin_org_grant stores (required for a correction, as the server requires). One request id per
// open form: a double click, or a retry after a lost response, sends the same id and the database
// applies it once. A new id is made only after the grant went through.
type Fields = typeof EMPTY

// The form's state and what follows from it: the chosen package, the draft the dialog shows, and
// whether the numbers are complete enough to open the dialog.
function useGrantDraft(packages: OrgPackage[], pool: number) {
  const [kind, setKind] = useState<GrantKind>('bank_grant')
  const [fields, setFields] = useState(EMPTY)
  const adjust = kind === 'admin_adjust'
  const chosen = adjust ? undefined : packages.find((p) => p.id === fields.packageId)
  const draft: GrantDraftFields = { kind, ...fields, packageId: chosen?.id ?? '', cny: adjust ? '' : fields.cny, packageName: chosen?.name ?? null }
  const preview = grantPreview({ kind, credits: fields.credits, packageCredits: chosen?.credits ?? null }, pool)
  // A correction past zero still opens the dialog, which says why it cannot go ahead.
  const ready = preview.ok || preview.why !== 'amount'
  const set = (patch: Partial<Fields>) => setFields((f) => ({ ...f, ...patch }))
  return { kind, setKind, fields, set, reset: () => setFields(EMPTY), chosen, draft, ready }
}

export function GrantForm({ orgId, orgName, pool, packages, grant }: Props) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [confirming, setConfirming] = useState(false)
  const form = useGrantDraft(packages, pool)
  const { pending, outcome, run, clear } = useOrgAction()
  const { draft } = form

  const submit = (note: string) => {
    run(() => grant({ orgId, requestId, kind: draft.kind, packageId: draft.packageId, credits: draft.credits, cny: draft.cny, reference: draft.reference, note }), () => {
      setRequestId(crypto.randomUUID())
      form.reset()
      setConfirming(false)
    })
  }

  return (
    <Card title={COPY.grantTitle} hint={CREDITS_COPY.grantHintConfirm}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (pending || !form.ready) return
          clear()
          setConfirming(true)
        }}
      >
        <GrantFields form={form} packages={packages} />
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={pending || !form.ready}>{CREDITS_COPY.review}</Button>
          {confirming ? null : <Outcome outcome={outcome} />}
        </div>
      </form>
      {confirming ? (
        <GrantConfirm
          orgName={orgName}
          pool={pool}
          draft={draft}
          packageCredits={form.chosen?.credits ?? null}
          pending={pending}
          error={outcome && !outcome.ok ? outcome.message : null}
          onCancel={() => setConfirming(false)}
          onConfirm={submit}
        />
      ) : null}
    </Card>
  )
}

function GrantFields({ form, packages }: { form: ReturnType<typeof useGrantDraft>; packages: OrgPackage[] }) {
  const { kind, setKind, fields, set, chosen } = form
  const adjust = kind === 'admin_adjust'
  return (
    <>
      <Field label={COPY.grantKind}>
        <Select value={kind} onChange={(e) => setKind(e.target.value === 'admin_adjust' ? 'admin_adjust' : 'bank_grant')}>
          <option value="bank_grant">{COPY.kindBank}</option>
          <option value="admin_adjust">{COPY.kindAdjust}</option>
        </Select>
      </Field>
      {adjust ? null : <PackagePick packages={packages} value={fields.packageId} onChange={(id) => set({ packageId: id, credits: '' })} />}
      <Field label={COPY.credits} hint={adjust ? COPY.creditsAdjustHint : COPY.creditsHint}>
        <Input inputMode={adjust ? 'text' : 'numeric'} value={fields.credits} placeholder={chosen ? String(chosen.credits) : ''} onChange={(e) => set({ credits: e.target.value })} />
      </Field>
      {adjust ? null : <Field label={COPY.receivedCny}><Input inputMode="decimal" value={fields.cny} onChange={(e) => set({ cny: e.target.value })} /></Field>}
      <Field label={COPY.reference}><Input value={fields.reference} maxLength={200} onChange={(e) => set({ reference: e.target.value })} /></Field>
    </>
  )
}

function PackagePick({ packages, value, onChange }: { packages: OrgPackage[]; value: string; onChange: (id: string) => void }) {
  return (
    <Field label={COPY.package}>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{COPY.packageNone}</option>
        {packages.filter((p) => p.active || p.id === value).map((p) => (
          <option key={p.id} value={p.id}>{p.name} · {p.credits}</option>
        ))}
      </Select>
    </Field>
  )
}
