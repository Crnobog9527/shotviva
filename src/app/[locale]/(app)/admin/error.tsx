'use client'

import { AdminError } from '@/core/admin/shell'

// Error boundaries are Client Components. This one sits inside the admin layout, so the shell stays.
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  return <AdminError error={error} retry={retry} />
}
