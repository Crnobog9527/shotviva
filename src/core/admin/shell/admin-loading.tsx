import { SHELL_COPY } from './copy'

const BLOCK = 'rounded-md bg-muted motion-safe:animate-pulse'

// What every admin page shows while it reads (DESIGN §7.1.8): the page's outline, a title, a
// filter row and a table's worth of rows, inside the shell, so the sidebar stays put and the
// page is never blank. The widths repeat so the rows read as a table, not as noise.
export function AdminLoading() {
  return (
    <div role="status" aria-label={SHELL_COPY.loading} className="mx-auto grid w-full max-w-[100rem] grid-cols-[minmax(0,1fr)] gap-6 p-4 md:p-6">
      <div className={`${BLOCK} h-7 w-40`} />
      <div className="flex flex-wrap gap-2">
        <div className={`${BLOCK} h-10 w-full max-w-xs`} />
        <div className={`${BLOCK} hidden h-10 w-32 sm:block`} />
        <div className={`${BLOCK} hidden h-10 w-32 sm:block`} />
      </div>
      <div className="grid gap-px overflow-hidden rounded-lg border border-border">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((row) => (
          <div key={row} className="flex items-center gap-4 bg-card px-4 py-3.5">
            <div className={`${BLOCK} h-4 w-1/4`} />
            <div className={`${BLOCK} hidden h-4 w-1/6 md:block`} />
            <div className={`${BLOCK} hidden h-4 w-1/6 md:block`} />
            <div className={`${BLOCK} ml-auto h-4 w-16`} />
          </div>
        ))}
      </div>
    </div>
  )
}
