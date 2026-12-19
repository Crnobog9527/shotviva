import type { ReactNode } from 'react'

import type { ReviewInput } from '../schema'

// Same shape as core/admin's ActionResult, so the page can wrap the action with runAdminAction.
export type ReviewResult = { ok: true } | { ok: false; code: string; message: string }

export type ReviewActions = { review: (input: ReviewInput) => Promise<ReviewResult> }

export type TemplateOption = { id: string; name: string }

// The 关联模板 control, supplied by the page (core cannot reach the image module's picker): a
// visual picker in place of the plain select (Owner 2026-12-19).
export type TemplateFieldProps = { id: string; value: string; onChange: (id: string) => void; disabled: boolean }
export type RenderTemplateField = (props: TemplateFieldProps) => ReactNode
