'use client'

import { useTranslations } from 'next-intl'
import type { ReactNode } from 'react'

import { balanceSentence } from '@/core/app-shell/balance-copy'
import type { Balance } from '@/core/billing/pools'
import type { OutputAspect, Resolution } from '@/core/templates'

import type { MembershipTier } from '@/core/config'

import { AgainNote } from '../again/again-note'
import type { AgainStart } from '../again/again-start'
import { MissingPhoto } from '../again/missing-photo'
import { allowsNoPhoto, isSlotTemplate, slotsOfTemplate, type CatalogueTemplate } from '../catalogue/catalogue-template'
import { TemplateToggles, type ToggleSurface } from '../toggles'
import { BatchHint } from './batch-hint'
import { BatchPhotos } from './batch-photos'
import { ResolutionPicker, SizePicker } from './option-pickers'
import { PhotoCard } from './photo-card'
import { PhotoPickers } from './photo-pickers'
import { CopyFields, NoteField } from './text-fields'
import { FieldGroups } from './field-groups'
import { useOverPick } from './use-over-pick'
import { SlotBoxes } from './slot-boxes'
import type { PhotoBatch, SlotPhotos } from './use-photo-batch'
import { chosenAspect, templateOptions } from './output-choice'
import { notePlaceholder, sizeLabel } from './workspace-options'
import { clearCopy, copyExamples, typedCopy } from './copy-examples'
import { ExampleTools } from './example-tools'

// toggles (T89): the template's on/off options, key → on; {} is every one off.
export type FormValues = { aspect: OutputAspect; resolution: Resolution; note: string; copy: Record<string, string>; toggles: Record<string, boolean> }

type Props = {
  template: CatalogueTemplate
  // null: signed out (the public template panel): no balance line, every tier offered as is.
  balance: Balance | null
  tier: MembershipTier | null
  photos: PhotoBatch
  // A slot template's photos by slot (§5.1e); its boxes take the photo section's place.
  slots?: SlotPhotos
  values: FormValues
  onChange(next: Partial<FormValues>): void
  // Opened with Make again (T40): the note on top, and the photo slot when the photo is missing.
  again?: AgainStart | null
  // Under the photo slot: the creation dialog's way to a batch on the workspace page.
  photoExtra?: ReactNode
  // Which frame renders the form, for the template_toggle event (T89).
  surface?: Exclude<ToggleSurface, 'home'>
  // The form opened with the cover's text (useWorkspaceDraft.fromExamples): greyer until edited,
  // with 全部清空 / 恢复示例 over the fields.
  examples?: boolean
  detailsStatus?: ReactNode
}

// One column, one scroll, no wizard (DESIGN §4.3): photo → text the template needs → its on/off
// options (T89) → the optional note → size → resolution, then the balance line above the action bar. The one form
// source (T38): the workspace page and the creation dialog both render it, and their frames
// set the side padding.
export function WorkspaceForm({ template, balance, tier, photos, slots, values, onChange, again, photoExtra, surface = 'workspace', examples = false, detailsStatus }: Props) {
  const t = useTranslations('app')
  const balanceT = useTranslations('app.balance')
  const noteT = useTranslations('app.workspace.notePlaceholder')
  const options = templateOptions(template)
  const ratio = photos.photos[0]?.originalRatio
  const ratioForSize = photos.photos.length === 0 && allowsNoPhoto(template) ? 1 : ratio
  const aspect = chosenAspect(values.aspect, options, ratioForSize)
  return (
    <>
      {again ? <AgainNote again={again} template={template} photoRatio={ratioForSize} /> : null}
      <AskedFor template={template} photos={photos} slots={slots} values={values} onChange={onChange} again={again} tier={tier} photoExtra={photoExtra} examples={examples} />
      {detailsStatus}
      <TemplateToggles className="pt-6" template={template} values={values.toggles} onChange={(toggles) => onChange({ toggles })} surface={surface} />
      <div className="pt-6">
        <NoteField value={values.note} placeholder={notePlaceholder(template.category, noteT)} onChange={(note) => onChange({ note })} />
      </div>
      <Section
        id="size-h"
        title={t('workspace.size')}
        aside={
          <span className="text-caption text-muted-foreground">
            {aspect ? sizeLabel(aspect, t) : null}
          </span>
        }
      >
        <SizePicker options={options} photoRatio={ratioForSize} value={values.aspect} onChange={(aspect) => onChange({ aspect })} />
      </Section>
      {/* Phones pick the tier in the generate dialog (DESIGN §4.3 step 6), not in the form. */}
      {options.resolutions.length > 1 ? <Section id="res-h" title={t('workspace.resolution')} className="max-md:hidden">
        <ResolutionPicker options={options} aspect={values.aspect} photoRatio={ratioForSize} value={values.resolution} costs={template.creditsCost} balance={balance} onChange={(resolution) => onChange({ resolution })} choice />
      </Section> : null}
      {balance ? <p className="flex items-center gap-2 pt-5 text-caption text-muted-foreground">
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 flex-none text-primary" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 8v4.5M12 16h.01" />
        </svg>
        {balanceSentence(balance, balanceT)}
      </p> : null}
    </>
  )
}

type AskedProps = Pick<Props, 'template' | 'photos' | 'slots' | 'values' | 'onChange' | 'again' | 'tier' | 'photoExtra' | 'examples'>

// What the template asks for: its titled groups when it has them (fields.groups, Owner
// 2026-11-14), else the photo or slot boxes followed by the text fields.
function AskedFor(props: AskedProps) {
  const { template, slots, values, onChange, again, examples } = props
  const groups = template.groups ?? []
  const tools = examples ? <Examples template={template} values={values} onChange={onChange} /> : null
  if (groups.length > 0 && (slots || !isSlotTemplate(template))) {
    return (
      <>
        {tools}
        <FieldGroups groups={groups} fields={template.copyFields} slots={slotsOfTemplate(template)} photos={slots} examples={examples}
          copy={values.copy} onCopy={(copy) => onChange({ copy })} missing={again?.missing ?? null} />
      </>
    )
  }
  return (
    <>
      <ImagesSection {...props} />
      {tools}
      <TextFields template={template} values={values} onChange={onChange} examples={examples} />
    </>
  )
}

// Only for a template whose fields carry the cover's text.
function Examples({ template, values, onChange }: Pick<Props, 'template' | 'values' | 'onChange'>) {
  const t = useTranslations('app.workspace.examples')
  const examples = copyExamples(template.copyFields)
  if (Object.keys(examples).length === 0) return null
  const typed = typedCopy(template.copyFields, values.copy)
  return (
    <div className="pt-6">
      <ExampleTools hint={t('hint')} typed={typed}
        onClearAll={() => onChange({ copy: clearCopy(values.copy, template.copyFields.map((field) => field.key)) })}
        onRestore={() => onChange({ copy: { ...values.copy, ...examples } })} />
    </div>
  )
}

// The named image slots (§5.1e) for a slot template, else the photo section.
function ImagesSection({ template, photos, slots, values, onChange, again, tier, photoExtra }: AskedProps) {
  if (!slots || !isSlotTemplate(template)) return <PhotoSection template={template} photos={photos} again={again} tier={tier} photoExtra={photoExtra} />
  return <SlotBoxes slots={slotsOfTemplate(template)} photos={slots} fields={template.copyFields} copy={values.copy} onCopy={(copy) => onChange({ copy })} missing={again?.missing ?? null} />
}

// The template's text fields, less the notes drawn under their image slots.
function TextFields({ template, values, onChange, examples }: Pick<Props, 'template' | 'values' | 'onChange' | 'examples'>) {
  const notes = new Set(slotsOfTemplate(template).flatMap((slot) => (slot.note ? [slot.note] : [])))
  const fields = template.copyFields.filter((field) => !notes.has(field.key))
  if (fields.length === 0) return null
  return (
    <div className="pt-6">
      <CopyFields fields={fields} values={values.copy} onChange={(copy) => onChange({ copy })} examples={examples} />
    </div>
  )
}

function PhotoSection({ template, photos, again, tier, photoExtra }: Pick<Props, 'template' | 'photos' | 'again' | 'tier' | 'photoExtra'>) {
  const t = useTranslations('app')
  if (template.photoInput === 'none') return null
  const optional = template.photoInput === 'optional'
  const label = t(photos.batchMax > 1 ? 'workspace.yourPhotos' : 'workspace.yourPhoto')
  return (
    <Section id="photo-h" title={optional ? `${label} ${t('workspace.optional')}` : label} aside={<PhotoAside photos={photos} />}>
      <PhotoField optional={optional} photos={photos} missing={again?.missing ?? null} tier={tier} cropHint={template.category === FOOD_CATEGORY} />
      <BatchHint tier={tier} dropped={photos.dropped} />
      {photoExtra}
    </Section>
  )
}

// Food photos are often a whole table or a full tray; the card says the crop helps (Owner 2026-12-09).
const FOOD_CATEGORY = 'food-drink'

// Single-photo tiers keep the one-photo card with Replace; Pro and Max get the batch list. Make
// again without its photo asks for it again in the empty slot. Every multi-photo pick goes
// through useOverPick: more than the plan runs opens the paywall on the next plan (T107).
function PhotoField({ photos, missing, tier, optional, cropHint }: { cropHint: boolean; optional: boolean; photos: PhotoBatch; missing: 'old' | 'failed' | null; tier: MembershipTier | null }) {
  const pick = useOverPick(tier, photos)
  const [first] = photos.photos
  if (!first && missing) return <MissingPhoto reason={missing} multiple={photos.batchMax > 1} onPick={pick} />
  if (photos.batchMax <= 1) {
    // Starter may pick several from the gallery: the first is kept and the paywall opens on Pro.
    return first ? <PhotoCard onRemove={optional ? () => photos.remove(first.id) : undefined} photo={first} upload={first.upload} onPick={(file) => photos.add([file])} cropHint={cropHint} /> : <PhotoPickers onPick={pick} multiple={pick.upsell} />
  }
  if (!first) return <PhotoPickers onPick={pick} multiple />
  return <BatchPhotos photos={photos.photos} max={photos.batchMax} tier={tier} onAdd={pick} onRemove={photos.remove} />
}

// "4:5 · as shot" for one photo; "3 / 10" for a batch.
function PhotoAside({ photos }: { photos: PhotoBatch }) {
  const t = useTranslations('app')
  const [first] = photos.photos
  if (photos.batchMax > 1 && first) {
    return <span className="font-mono text-caption text-muted-foreground">{t('workspace.counter', { count: photos.photos.length, max: photos.batchMax })}</span>
  }
  if (photos.batchMax > 1 || !first?.ratio) return null
  return (
    <span className="text-caption text-muted-foreground">
      <span className="font-mono">{first.ratio}</span> · {t('sizes.asShot')}
    </span>
  )
}

function Section({ id, title, aside, children, className }: { id: string; title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-labelledby={id} className={className ? `pt-6 ${className}` : 'pt-6'}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-headline leading-[1.2] font-semibold tracking-[-0.01em]">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}
