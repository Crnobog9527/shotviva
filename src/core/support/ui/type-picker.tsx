'use client'

import { useTranslations } from 'next-intl'

import { cn } from '../../ui/cn'
import { TICKET_TYPES, type TicketType } from '../rules'

// One plain list, every type styled alike: a refund request is not singled out by colour, icon
// or position beyond following billing (ARCHITECTURE §10 「站内工单」).
// error: the message shown under the list after a send without a type, tied to the group (WCAG 3.3.1).
type Props = { value: TicketType | null; onChange(type: TicketType): void; error?: string | null }

export function TypePicker({ value, onChange, error = null }: Props) {
  const t = useTranslations('app.support')
  return (
    // A radiogroup so the requirement is announced on the group, not on each option (WCAG 3.3.2).
    <fieldset role="radiogroup" aria-required="true" aria-invalid={error ? true : undefined} aria-describedby={error ? 'ticket-type-error' : undefined} className="grid gap-2">
      <legend className="pb-2 text-headline font-semibold">
        {t('new.typeLabel')} <span className="text-body font-normal text-muted-foreground">{t('new.required')}</span>
      </legend>
      <div className="hairline-lit grid overflow-hidden rounded-panel bg-card">
        {TICKET_TYPES.map((type) => (
          <label
            key={type}
            className={cn(
              'press flex min-h-12 cursor-pointer items-center gap-3 px-4 text-body',
              'not-last:shadow-[inset_0_-1px_0_var(--border)]',
            )}
          >
            <input
              type="radio"
              name="type"
              value={type}
              checked={value === type}
              onChange={() => onChange(type)}
              className="size-5 accent-[var(--primary)]"
            />
            {t(`types.${type}`)}
          </label>
        ))}
      </div>
      {error && (
        <p id="ticket-type-error" className="text-caption leading-[1.4] text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  )
}
