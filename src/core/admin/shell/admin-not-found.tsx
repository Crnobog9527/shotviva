import Link from 'next/link'

import { Button } from '@/core/ui/button'

import { SHELL_COPY } from './copy'

const COPY = SHELL_COPY.notFound

// What an admin sees when a page under /admin calls notFound(): an org, user, code or post that
// does not exist. In Chinese and inside the shell, so the sidebar still works. Before this the
// nearest not-found page was the app's (customer wording, "Browse templates"), which also replaced
// the admin layout. Static text only: nothing here reads data.
export function AdminNotFound() {
  return (
    <div className="mx-auto grid w-full max-w-xl gap-3 p-4 pt-16 text-center md:p-6 md:pt-24">
      <h1 className="text-xl font-semibold">{COPY.title}</h1>
      <p className="text-sm text-muted-foreground">{COPY.body}</p>
      <div className="mt-2 flex justify-center">
        <Button asChild>
          <Link href="/admin">{COPY.home}</Link>
        </Button>
      </div>
    </div>
  )
}
