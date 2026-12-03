'use client'

import { useState } from 'react'

import { Button } from '@/core/ui/button'
import { Input } from '@/core/ui/input'

import { ConfirmDialog } from '../ui/confirm-dialog'
import { ORGS_COPY as COPY, USAGE_FIELDS, type UsageField } from '../orgs/copy'
import { SETTINGS_COPY } from '../orgs/settings-copy'
import { savingSuspends } from '../orgs/suspend'
import type { LimitCaps, OrgActionResult, OrgRow } from '../orgs/types'
import { Card, Check, Field, Outcome, Select } from './fields'
import { useOrgAction } from './use-org-action'

export type SaveOrgAction = (input: unknown) => Promise<OrgActionResult<{ updatedAt: string }>>

function usageText(org: OrgRow): Record<UsageField, string> {
  const show = (value: number | null) => (value === null ? '' : String(value))
  return { concurrency: show(org.concurrency), per_window: show(org.perWindow), batch_max: show(org.batchMax), multi_template_max: show(org.multiTemplateMax) }
}

function initial(org: OrgRow) {
  return {
    name: org.name, status: org.status, note: org.adminNote ?? '', usage: usageText(org),
    batchZip: org.batchZip, earlyFeatures: org.earlyFeatures, affiliateEnabled: org.affiliateEnabled,
    levels: org.affiliateLevels, rotateInvite: false,
  }
}

type FormState = ReturnType<typeof initial>
type Set = (patch: Partial<FormState>) => void

type Props = { org: OrgRow; caps: LimitCaps; memberCount: number; save: SaveOrgAction }

// One 保存 for the whole form (admin_org_update, unchanged). Turning the workspace off asks first
// in the shared confirm dialog with what it affects; every other save goes straight through.
export function OrgEditForm({ org, caps, memberCount, save }: Props) {
  const [updatedAt, setUpdatedAt] = useState(org.updatedAt)
  const [form, setForm] = useState(() => initial(org))
  const [confirming, setConfirming] = useState(false)
  const { pending, outcome, run, clear } = useOrgAction()
  const set: Set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const submit = () => {
    const { levels, usage, ...rest } = form
    run(() => save({ id: org.id, expectedUpdatedAt: updatedAt, ...rest, ...usage, affiliateLevels: levels }), (result) => {
      if (result.value) setUpdatedAt(result.value.updatedAt)
      set({ rotateInvite: false })
      setConfirming(false)
    })
  }

  return (
    <Card title={COPY.editTitle}>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (pending) return
          if (!savingSuspends(org.status, form.status)) return submit()
          clear()
          setConfirming(true)
        }}
      >
        <BasicFields form={form} set={set} />
        <UsageFields form={form} set={set} caps={caps} />
        <AffiliateFields form={form} set={set} />
        <Check label={COPY.rotateInvite} checked={form.rotateInvite} onChange={(e) => set({ rotateInvite: e.target.checked })} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>{pending ? COPY.saving : COPY.save}</Button>
          {confirming ? null : <Outcome outcome={outcome} />}
        </div>
      </form>
      {confirming ? (
        <ConfirmDialog
          open
          onCancel={() => setConfirming(false)}
          title={SETTINGS_COPY.suspendTitle(org.name)}
          impact={[{ label: SETTINGS_COPY.suspendStatus, before: SETTINGS_COPY.on, after: SETTINGS_COPY.off }]}
          notes={SETTINGS_COPY.suspendNotes(memberCount, org.poolCredits)}
          undo={{ possible: true, how: SETTINGS_COPY.suspendUndo }}
          confirmLabel={SETTINGS_COPY.suspendConfirm}
          pending={pending}
          error={outcome && !outcome.ok ? outcome.message : null}
          onConfirm={submit}
        />
      ) : null}
    </Card>
  )
}

function BasicFields({ form, set }: { form: FormState; set: Set }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={COPY.name}><Input value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label={COPY.status} hint={COPY.statusHint}>
        <Select value={form.status} onChange={(e) => set({ status: e.target.value === 'suspended' ? 'suspended' : 'active' })}>
          <option value="active">{COPY.statusActive}</option>
          <option value="suspended">{COPY.statusSuspended}</option>
        </Select>
      </Field>
      <Field label={COPY.note} className="sm:col-span-2"><Input value={form.note} maxLength={2000} onChange={(e) => set({ note: e.target.value })} /></Field>
    </div>
  )
}

function UsageFields({ form, set, caps }: { form: FormState; set: Set; caps: LimitCaps }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="font-medium">{COPY.usageTitle}</legend>
      <p className="text-sm text-muted-foreground">{COPY.usageHint}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {USAGE_FIELDS.map(({ key, label }) => (
          <Field key={key} label={label} hint={COPY.capLabel(caps[key])}>
            <Input inputMode="numeric" value={form.usage[key]} placeholder="—" onChange={(e) => set({ usage: { ...form.usage, [key]: e.target.value } })} />
          </Field>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-6">
        <Check label={COPY.batchZip} checked={form.batchZip} onChange={(e) => set({ batchZip: e.target.checked })} />
        <Check label={COPY.earlyFeatures} checked={form.earlyFeatures} onChange={(e) => set({ earlyFeatures: e.target.checked })} />
      </div>
    </fieldset>
  )
}

function AffiliateFields({ form, set }: { form: FormState; set: Set }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="font-medium">{COPY.affiliateTitle}</legend>
      <Check label={COPY.affiliateEnabled} checked={form.affiliateEnabled} onChange={(e) => set({ affiliateEnabled: e.target.checked })} />
      <Field label={COPY.affiliateLevels} className="sm:max-w-xs">
        <Select value={form.levels} disabled={!form.affiliateEnabled} onChange={(e) => set({ levels: e.target.value === '2' ? 2 : 1 })}>
          <option value="1">{COPY.level1}</option>
          <option value="2">{COPY.level2}</option>
        </Select>
      </Field>
      <p className="text-xs text-muted-foreground">{COPY.affiliateRatesNote}</p>
    </fieldset>
  )
}
