import { OVERVIEW_COPY } from './copy'

// One band failed to read: say which, and leave the rest of the page alone (rules §8).
export function BandError({ name }: { name: string }) {
  return (
    <p role="alert" className="rounded-lg border border-destructive/60 px-4 py-3 text-sm">
      {OVERVIEW_COPY.band.error(name)} {OVERVIEW_COPY.band.retry}
    </p>
  )
}
