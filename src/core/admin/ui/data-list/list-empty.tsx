import Link from 'next/link'

import { DATA_LIST_COPY as COPY } from './copy'

type Props = { filtered: boolean; clearHref: string; title: string; body?: string }

// The two empty states (DESIGN §7.1 §8): with no filter set, the list's own "nothing yet" line;
// with filters set, "no match" and a way to clear them.
export function ListEmpty({ filtered, clearHref, title, body }: Props) {
  return (
    <div className="rounded-lg border border-dashed border-border px-6 py-12 text-center">
      <p className="font-medium">{filtered ? COPY.noMatchTitle : title}</p>
      <p className="mt-2 text-sm text-muted-foreground">{filtered ? COPY.noMatchBody : body}</p>
      {filtered ? (
        <Link href={clearHref} className="mt-4 inline-block text-sm text-primary hover:underline">
          {COPY.clear}
        </Link>
      ) : null}
    </div>
  )
}
