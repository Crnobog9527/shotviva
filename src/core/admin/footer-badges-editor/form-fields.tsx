'use client'

import { useId } from 'react'

import { Input } from '@/core/ui/input'

type FieldProps = { label: string; hint?: string; value: string; type?: string; onChange: (value: string) => void }

export function FormField({ label, hint, value, type = 'text', onChange }: FieldProps) {
  const id = useId()
  return (
    <div className="grid gap-1 text-sm">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <Input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} />
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}
