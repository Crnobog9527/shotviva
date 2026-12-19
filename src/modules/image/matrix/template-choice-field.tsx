'use client'

/* eslint-disable @next/next/no-img-element -- template covers from the catalogue */
import { useRef, useState } from 'react'

import { cn } from '@/core/ui/cn'

import type { CatalogueTemplate } from '../catalogue/catalogue-template'
import type { PickerBrowse } from '../catalogue/picker-browse'
import { TemplatePicker } from './template-picker'

type Props = {
  id?: string
  templates: readonly CatalogueTemplate[]
  browse: PickerBrowse | null
  value: string
  onChange(id: string): void
  // The button's text before anything is chosen, and the picker's line under its title.
  placeholder: string
  description: string
  // A chosen id the catalogue no longer lists (taken down since): shown by this name.
  fallbackName?: (id: string) => string
  disabled?: boolean
}

// What the button shows for the chosen id: its cover and name, or only a name for one the
// catalogue no longer lists; nothing before a choice.
function shown(templates: readonly CatalogueTemplate[], value: string, fallbackName?: (id: string) => string) {
  if (!value) return { cover: null, name: null }
  const chosen = templates.find((template) => template.id === value)
  if (!chosen) return { cover: null, name: fallbackName?.(value) ?? value }
  return { cover: chosen.cover.after ?? chosen.cover.poster, name: chosen.name }
}

// One template, chosen from batch create's picker (covers, search, category chips): a button that
// shows the choice and opens the picker, where a tap chooses and closes it.
export function TemplateChoiceField({ id, templates, browse, value, onChange, placeholder, description, fallbackName, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const { cover, name } = shown(templates, value, fallbackName)
  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="border-input hover:bg-muted/50 flex min-h-14 w-full items-center gap-3 rounded-md border bg-transparent p-2 text-left text-sm disabled:opacity-50"
      >
        <span className="bg-muted relative block aspect-[4/5] w-10 shrink-0 overflow-hidden rounded-[6px]">
          {cover ? <img src={cover} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" /> : null}
        </span>
        <span className={cn('min-w-0 flex-1 truncate', !name && 'text-muted-foreground')}>{name ?? placeholder}</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="text-muted-foreground size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
      <TemplatePicker
        open={open}
        onOpenChange={setOpen}
        templates={templates}
        browse={browse}
        chosen={value ? [value] : []}
        max={1}
        description={description}
        onToggle={(picked) => {
          onChange(picked)
          setOpen(false)
        }}
        onCloseAutoFocus={(event) => {
          if (!button.current) return
          event.preventDefault()
          button.current.focus({ preventScroll: true })
        }}
      />
    </>
  )
}
