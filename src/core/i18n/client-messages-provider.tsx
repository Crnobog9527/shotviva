import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'
import type { ReactNode } from 'react'

import { pickMessages } from './client-messages'

// The messages a route segment's client components read, and only those (keys from
// app/[locale]/client-message-keys.ts). A nested provider replaces the one above it for its
// subtree (use-intl does not merge them), so the keys cover everything rendered inside;
// route-messages.test.ts checks that against the segment's client code, its lazy dialogs and
// sheets included. Server-side on purpose: no client code is added to any page (scripts/js-budget.json).
export async function ClientMessages({ keys, children }: { keys: readonly string[]; children: ReactNode }) {
  return <NextIntlClientProvider messages={pickMessages(await getMessages(), keys)}>{children}</NextIntlClientProvider>
}
