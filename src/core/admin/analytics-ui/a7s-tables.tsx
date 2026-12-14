import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import type { A7sReader, A7sRow } from '../analytics/a7s-read'
import { A7S_COPY as C } from './a7s-copy'
import { LINKS, StateNote, type Loadable, type Tab } from './a7s-parts'
import { DASH, n } from './format'
import { BlockFrame, Empty, LinkTabs } from './parts'

// The A7s tables: the three tabbed breakdowns, what AI reads, and custom events.

const NUM = 'text-right font-mono tabular-nums'

// ---- breakdowns ----------------------------------------------------------------------------

const regions = new Intl.DisplayNames(['zh-CN'], { type: 'region' })
const B = C.breakdowns

const LABELS: Record<string, (key: string) => string> = {
  channel: (key) => B.channels[key] ?? key,
  device: (key) => B.devices[key] ?? key,
  country: (key) => (/^[A-Z]{2}$/.test(key) ? `${regions.of(key) ?? key}（${key}）` : key),
}

export function rowLabel(dim: string, key: string): string {
  if (dim === 'source') return key === '' || key.toLowerCase() === 'direct' ? B.direct : key
  if (key === '') return B.none
  try {
    return LABELS[dim]?.(key) ?? key
  } catch {
    return key
  }
}

const countHeader = (dim: string) => (dim === 'entry_page' ? B.entries : dim === 'exit_page' ? B.exits : B.pageviews)

// One block with tabs (each tab is a link; only the chosen dimension is read).
export function A7sBreakdown({ title, desc, dim, tabs, state }: { title: string; desc: string; dim: string; tabs: Tab[]; state: Loadable<A7sRow[]> }) {
  return (
    <BlockFrame title={title} desc={desc}>
      <LinkTabs label={B.tabLabel(title)} tabs={tabs} current={dim} />
      {state.status !== 'ok' ? <StateNote state={state} /> : <RowsTable dim={dim} rows={state.data} />}
    </BlockFrame>
  )
}

function RowsTable({ dim, rows }: { dim: string; rows: A7sRow[] }) {
  if (rows.length === 0) return <Empty />
  const max = Math.max(1, ...rows.map((row) => row.visitors))
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{tabName(dim)}</TableHead>
          <TableHead className="w-20 text-right">{B.visitors}</TableHead>
          <TableHead className="w-20 text-right">{countHeader(dim)}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.key}>
            <TableCell className="relative max-w-72 truncate" title={row.key}>
              <span className="absolute inset-y-1 left-0 rounded-sm bg-primary/10" style={{ width: `${(row.visitors / max) * 100}%` }} aria-hidden />
              <span className="relative">{rowLabel(dim, row.key)}</span>
            </TableCell>
            <TableCell className={NUM}>{n(row.visitors)}</TableCell>
            <TableCell className={NUM}>{n(row.pageviews)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function tabName(dim: string): string {
  for (const group of [B.sources, B.pages, B.places]) {
    const tabs = group.tabs as Record<string, string>
    if (tabs[dim]) return tabs[dim]
  }
  return dim
}

// ---- AI readers ----------------------------------------------------------------------------

const A = C.ai

export function A7sAiBlock({ readers, pages }: { readers: Loadable<A7sReader[]>; pages: Loadable<A7sRow[]> }) {
  return (
    <BlockFrame title={A.title} desc={A.desc} links={LINKS}>
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="grid min-w-0 content-start gap-2">
          <h3 className="text-sm font-semibold">{A.readersTitle}</h3>
          {readers.status !== 'ok' ? <StateNote state={readers} /> : <ReadersTable rows={readers.data} />}
        </div>
        <div className="grid min-w-0 content-start gap-2">
          <h3 className="text-sm font-semibold">{A.pagesTitle}</h3>
          {pages.status !== 'ok' ? (
            <StateNote state={pages} />
          ) : pages.data.length === 0 ? (
            <Empty text={A.empty} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{A.page}</TableHead>
                  <TableHead className="w-20 text-right">{A.visits}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pages.data.map((row) => (
                  <TableRow key={row.key}>
                    <TableCell className="max-w-72 truncate" title={row.key}>{row.key || B.none}</TableCell>
                    <TableCell className={NUM}>{n(row.aiVisits)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </div>
    </BlockFrame>
  )
}

const lastSeen = (value: string | null) => (value === null ? DASH : value.replace('T', ' ').slice(0, 16))

function ReadersTable({ rows }: { rows: A7sReader[] }) {
  if (rows.length === 0) return <Empty text={A.empty} />
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{A.agent}</TableHead>
          <TableHead>{A.kind}</TableHead>
          <TableHead className="text-right">{A.visits}</TableHead>
          <TableHead className="text-right">{A.pages}</TableHead>
          <TableHead>{A.lastSeen}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.slice(0, 15).map((row) => (
          <TableRow key={`${row.kind}-${row.agent}`}>
            <TableCell>
              {row.agent}
              {row.vendor ? <span className="block text-xs text-muted-foreground">{row.vendor}</span> : null}
            </TableCell>
            <TableCell className="text-xs whitespace-nowrap">{A.kinds[row.kind] ?? row.kind}</TableCell>
            <TableCell className={NUM}>{n(row.visits)}</TableCell>
            <TableCell className={NUM}>{row.pages === null ? DASH : n(row.pages)}</TableCell>
            <TableCell className="font-mono text-xs whitespace-nowrap">{lastSeen(row.lastSeen)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

// ---- events --------------------------------------------------------------------------------

const E = C.events

export function A7sEventsBlock({ state }: { state: Loadable<A7sRow[]> }) {
  const rows = state.status === 'ok' ? state.data.filter((row) => row.key !== 'pageview') : []
  return (
    <BlockFrame title={E.title} desc={E.desc} links={LINKS}>
      {state.status !== 'ok' ? (
        <StateNote state={state} />
      ) : rows.length === 0 ? (
        <Empty text={E.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{E.event}</TableHead>
              <TableHead className="w-20 text-right">{E.visitors}</TableHead>
              <TableHead className="w-20 text-right">{E.count}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell>
                  {E.names[row.key] ?? row.key}
                  {E.names[row.key] ? <span className="ml-2 font-mono text-xs text-muted-foreground">{row.key}</span> : null}
                </TableCell>
                <TableCell className={NUM}>{n(row.visitors)}</TableCell>
                <TableCell className={NUM}>{n(row.pageviews)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </BlockFrame>
  )
}
