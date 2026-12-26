import { sql } from '@/lib/db';
import { getAllShows, getNightDateCentral, getTodayCentral } from '@/lib/shows';
import { listName } from '@/lib/catalogue';
import { addDays, bucketDays, type Bucket, type DayCount } from './range';

// Everything /admin/visitors shows for the last `days` days, today included.
// "Visitors" are counted once per day (the hash changes daily), so someone who
// comes back tomorrow counts again.

export type ShowVisits = {
  id: number;
  catalogueId: string;
  date: string;
  name: string;
  upcoming: boolean;
  visitors: number;
  ticketVisitors: number;
  rsvps: number;
  tickets: number;
};

export type VisitsReport = {
  /** First day anything was counted, or null when nothing has been yet. */
  since: string | null;
  visitors: number;
  views: number;
  /** The same number of days before, or null if counting started partway in. */
  previousVisitors: number | null;
  buckets: Bucket[];
  shows: ShowVisits[];
  pages: { path: string; name: string | null; visitors: number; views: number }[];
  sources: { source: string | null; visitors: number }[];
  devices: { device: string; visitors: number }[];
};

export async function getVisitsReport(days: number): Promise<VisitsReport> {
  const to = getTodayCentral();
  const from = addDays(to, 1 - days);
  const prevFrom = addDays(from, -days);
  const night = getNightDateCentral();

  const [[first], daily, [prev], pages, sources, devices, showRows, shows] = await Promise.all([
    sql<{ since: string | null }[]>`select min(day)::text as since from page_views`,
    sql<DayCount[]>`
      select day::text as day, count(distinct visitor)::int as visitors, count(*)::int as views
      from page_views where day between ${from} and ${to}
      group by day order by day
    `,
    sql<{ visitors: number }[]>`
      select count(distinct visitor)::int as visitors
      from page_views where day >= ${prevFrom} and day < ${from}
    `,
    sql<{ path: string; showId: number | null; visitors: number; views: number }[]>`
      select path, show_id::int as "showId", count(distinct visitor)::int as visitors, count(*)::int as views
      from page_views where day between ${from} and ${to}
      group by path, show_id order by visitors desc, views desc, path limit 12
    `,
    // Each visitor counts under the first source they arrived from that day.
    sql<{ source: string | null; visitors: number }[]>`
      select source, count(*)::int as visitors from (
        select distinct on (visitor) visitor, source
        from page_views where day between ${from} and ${to}
        order by visitor, (source is null), viewed_at
      ) v
      group by source order by visitors desc, source limit 12
    `,
    sql<{ device: string; visitors: number }[]>`
      select device, count(distinct visitor)::int as visitors
      from page_views where day between ${from} and ${to}
      group by device order by visitors desc
    `,
    // RSVPs and tickets from the same stretch, and none from before counting
    // began, so the columns compare.
    sql<{ id: number; visitors: number; ticketVisitors: number; rsvps: number; tickets: number }[]>`
      with start as (
        select greatest(${from}::date::timestamp at time zone 'America/Chicago',
                        (select min(viewed_at) from page_views)) as at
      )
      select s.id::int as id,
             coalesce(v.visitors, 0)::int as visitors,
             coalesce(v.ticket_visitors, 0)::int as "ticketVisitors",
             (select count(*) from rsvps r, start
               where r.show_id = s.id and r.created_at >= start.at)::int as rsvps,
             (select coalesce(sum(tp.quantity), 0) from ticket_purchases tp, start
               where tp.show_id = s.id and tp.status = 'completed' and tp.channel = 'advance'
                 and coalesce(tp.payment_created_at, tp.created_at) >= start.at)::int as tickets
      from shows s
      left join (
        select show_id, count(distinct visitor) as visitors,
               count(distinct visitor) filter (where is_tickets) as ticket_visitors
        from page_views where day between ${from} and ${to} and show_id is not null
        group by show_id
      ) v on v.show_id = s.id
      where s.announced and (s.date >= ${night} or v.visitors > 0)
    `,
    getAllShows(),
  ]);

  const byId = new Map(shows.map((s) => [Number(s.id), s]));
  const showList = showRows
    .flatMap((r): ShowVisits[] => {
      const s = byId.get(r.id);
      return s ? [{ ...r, catalogueId: s.catalogueId, date: s.date, name: listName(s), upcoming: s.date >= night }] : [];
    });
  // Next show first, then the past nights people still look at.
  const upcoming = showList.filter((s) => s.upcoming).sort((a, b) => a.date.localeCompare(b.date));
  const past = showList.filter((s) => !s.upcoming).sort((a, b) => b.visitors - a.visitors).slice(0, 8);

  const since = first?.since ?? null;
  return {
    since,
    visitors: daily.reduce((n, d) => n + d.visitors, 0),
    views: daily.reduce((n, d) => n + d.views, 0),
    previousVisitors: since && since <= prevFrom ? prev.visitors : null,
    buckets: bucketDays(daily, from, to, days > 90 ? 7 : 1),
    shows: [...upcoming, ...past],
    pages: pages.map(({ showId, ...p }) => {
      const s = showId ? byId.get(showId) : undefined;
      return { ...p, name: s ? `${listName(s)}${p.path.endsWith('/tickets') ? ' · tickets' : ''}` : null };
    }),
    sources: [...sources],
    devices: [...devices],
  };
}
