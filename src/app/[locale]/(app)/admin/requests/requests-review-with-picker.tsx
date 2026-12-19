'use client'

import { REQUESTS_COPY, RequestsReview, type ReviewActions, type TemplateOption } from '@/core/wishlist/admin-ui'
import { TemplateChoiceField, type CatalogueTemplate, type PickerBrowse } from '@/modules/image/template-choice'
import type { AdminRequest } from '@/core/wishlist'

type Props = {
  requests: AdminRequest[]
  templates: readonly TemplateOption[]
  choices: { templates: CatalogueTemplate[]; browse: PickerBrowse | null }
  actions: ReviewActions
}

// 标记已做出's 关联模板 is batch create's picker (covers, search, category chips), not a select of
// every template's name and slug (Owner 2026-12-19). Core cannot import the image module, so the
// page joins the two here.
export function RequestsReviewWithPicker({ requests, templates, choices, actions }: Props) {
  const nameOf = (id: string) => templates.find((template) => template.id === id)?.name ?? id
  return (
    <RequestsReview
      requests={requests}
      templates={templates}
      actions={actions}
      renderTemplateField={({ id, value, onChange, disabled }) => (
        <TemplateChoiceField
          id={id}
          templates={choices.templates}
          browse={choices.browse}
          value={value}
          onChange={onChange}
          disabled={disabled}
          placeholder={REQUESTS_COPY.ship.choose}
          description={REQUESTS_COPY.ship.pickerLine}
          fallbackName={nameOf}
        />
      )}
    />
  )
}
