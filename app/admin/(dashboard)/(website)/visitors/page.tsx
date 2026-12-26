import Link from 'next/link';
import { VisitorsChart } from '@/components/admin/analytics/VisitorsChart';
import { ADMIN_TABLE, ADMIN_TYPE, PageHeader, Panel } from '@/components/admin/ui';
import { shortDate } from '@/lib/catalogue';
import { RANGES, parseRange } from '@/lib/visits/range';
import { getVisitsReport, type ShowVisits } from '@/lib/visits/report';

export const dynamic = 'force-dynamic';

const n = (v: number) => v.toLocaleString('en-US');
const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '0%');

const PAGE_NAMES: Record<string, string> = {
  '/': 'Home page',
  '/archive': 'Archive',
  '/bands': 'Bands',
  '/videos': 'Videos',
  '/contact': 'Contact',
  '/rehearsal': 'Rehearsal space',
};
const DEVICE_NAMES: Record<string, string> = { phone: 'Phones', tablet: 'Tablets', computer: 'Computers' };

// Who's visiting the public site (lib/visits): first-party, no cookies, staff
// and bots left out.
export default async function VisitorsPage({ searchParams }: { searchParams: Promise<{ days?: string | string[] }> }) {
  const days = parseRange((await searchParams).days);
  const report = await getVisitsReport(days);
  const { visitors, views, previousVisitors } = report;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Public site"
        title="Analytics"
        description={`Who's visiting thebirdhaus.org. Logged-in staff and bots aren't counted.${
          report.since ? ` Counting since ${shortDate(report.since)}.` : ''
        }`}
        actions={
          <nav aria-label="Time range" className="text-body-3 flex flex-wrap gap-4">
            {RANGES.map((r) => (
              <Link
                key={r.days}
                href={`/admin/visitors?days=${r.days}`}
                aria-current={r.days === days ? 'true' : undefined}
                className={r.days === days ? `text-accent-red font-bold ${ADMIN_TYPE.focus}` : ADMIN_TYPE.link}
              >
                {r.label}
              </Link>
            ))}
          </nav>
        }
      />

      {!report.since ? (
        <Panel>
          <p className={ADMIN_TYPE.body}>No visits yet. They show up here as soon as someone opens the site.</p>
        </Panel>
      ) : (
        <>
          <Panel title={days > 90 ? 'Visitors per week' : 'Visitors per day'}>
            <div className="mb-5 flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <p>
                <span className={ADMIN_TYPE.title}>{n(visitors)}</span> visitor{visitors === 1 ? '' : 's'}
              </p>
              <p>
                <span className={ADMIN_TYPE.title}>{n(views)}</span> page view{views === 1 ? '' : 's'}
              </p>
              {previousVisitors !== null && (
                <p className={ADMIN_TYPE.meta}>
                  {n(previousVisitors)} visitor{previousVisitors === 1 ? '' : 's'} in the {days} days before
                </p>
              )}
            </div>
            <VisitorsChart buckets={report.buckets} />
            <p className={`${ADMIN_TYPE.meta} mt-4 max-w-prose`}>
              A visitor is counted once a day, so someone who comes back tomorrow counts again.
            </p>
          </Panel>

          <Panel title="Shows">
            <ShowsTable shows={report.shows} />
          </Panel>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 *:min-w-0">
            <Panel title="Top pages">
              <CountList
                total={visitors}
                rows={report.pages.map((p) => ({
                  key: p.path,
                  label: p.name ?? PAGE_NAMES[p.path] ?? p.path,
                  href: p.path,
                  count: p.visitors,
                }))}
              />
            </Panel>
            <div className="space-y-6">
              <Panel title="Where they came from">
                <CountList
                  total={visitors}
                  rows={report.sources.map((s) => ({
                    key: s.source ?? '',
                    label: s.source ?? 'Direct or unknown',
                    count: s.visitors,
                  }))}
                />
              </Panel>
              <Panel title="Devices">
                <CountList
                  total={visitors}
                  rows={report.devices.map((d) => ({ key: d.device, label: DEVICE_NAMES[d.device], count: d.visitors }))}
                />
              </Panel>
            </div>
          </div>
        </>
      )}
    </main>
  );
}

function ShowsTable({ shows }: { shows: ShowVisits[] }) {
  if (shows.length === 0) return <p className={ADMIN_TYPE.body}>No show pages visited in this stretch.</p>;
  const num = `${ADMIN_TABLE.td} ${ADMIN_TABLE.num}`;
  const numHead = `${ADMIN_TABLE.th} text-right`;
  // On a phone the name takes its own line, with the four counts under it.
  const stack = 'grid grid-cols-4 sm:table-row';
  const rows = (list: ShowVisits[]) =>
    list.map((s) => (
      <tr key={s.id} className={`${ADMIN_TABLE.row} ${stack}`}>
        <td className={`${ADMIN_TABLE.td} col-span-4`}>
          <Link href={`/admin/shows/${s.id}`} className={ADMIN_TYPE.link}>
            {s.name}
          </Link>
          <span className={`${ADMIN_TYPE.meta} block`}>{shortDate(s.date)} · {s.catalogueId}</span>
        </td>
        <td className={num}>{n(s.visitors)}</td>
        <td className={num}>{n(s.ticketVisitors)}</td>
        <td className={num}>{n(s.rsvps)}</td>
        <td className={num}>{n(s.tickets)}</td>
      </tr>
    ));
  const past = shows.filter((s) => !s.upcoming);
  return (
    <div className="overflow-x-auto">
      <table className={`${ADMIN_TABLE.table} block sm:table`}>
        <thead className={`${ADMIN_TABLE.head} block sm:table-header-group`}>
          <tr className={`${stack} items-end`}>
            <th className={`${ADMIN_TABLE.th} hidden sm:table-cell`}>Show</th>
            <th className={numHead}>Visitors</th>
            <th className={numHead}>Tix page</th>
            <th className={numHead}>RSVPs</th>
            <th className={numHead}>Tickets</th>
          </tr>
        </thead>
        <tbody className="block sm:table-row-group">{rows(shows.filter((s) => s.upcoming))}</tbody>
        {past.length > 0 && (
          <tbody className="block sm:table-row-group">
            <tr>
              <th colSpan={5} scope="rowgroup" className={`${ADMIN_TABLE.th} text-surface-ink/60 pt-5 text-left`}>
                Past shows
              </th>
            </tr>
            {rows(past)}
          </tbody>
        )}
      </table>
    </div>
  );
}

// A ranked list with a bar behind each count's share of all visitors.
function CountList({
  rows,
  total,
}: {
  rows: { key: string; label: string; href?: string; count: number }[];
  total: number;
}) {
  if (rows.length === 0) return <p className={ADMIN_TYPE.body}>Nothing in this stretch.</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key}>
          <div className={`${ADMIN_TYPE.body} flex items-baseline justify-between gap-4`}>
            {r.href ? (
              <a href={r.href} target="_blank" rel="noreferrer" className={`${ADMIN_TYPE.link} min-w-0 truncate`}>
                {r.label}
              </a>
            ) : (
              <span className="min-w-0 truncate">{r.label}</span>
            )}
            <span className="shrink-0 tabular-nums">
              {n(r.count)} <span className={ADMIN_TYPE.meta}>{share(r.count, total)}</span>
            </span>
          </div>
          <div aria-hidden className="bg-surface-paper-shade mt-1 h-1.5">
            <div className="bg-spectrum-violet h-full" style={{ width: share(r.count, total) }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
