import type postgres from 'postgres';
import { sql } from './db';
import type { ShowSeries } from './shows';

// Series (132_series.sql, 133_show_series.sql): a named run of shows, e.g.
// Winter Shindig or Fresh Cuts. A series only groups shows; each night keeps
// its own lineup, tickets and settlement. A show can be in several series
// (show_series), with its own "Night N" in each.

export interface SeriesOption {
  id: number;
  name: string;
  slug: string;
  // Suggested night number for the next show added: highest used + 1.
  nextNumber: number;
}

// For the show form's Series picker.
export async function getSeriesOptions(): Promise<SeriesOption[]> {
  const rows = await sql<Array<{ id: string; name: string; slug: string; max_number: number | null }>>`
    select s.id, s.name, s.slug,
      (select max(ss.night_number) from show_series ss where ss.series_id = s.id) as max_number
    from series s
    order by s.name asc
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    slug: r.slug,
    nextNumber: (r.max_number ?? 0) + 1,
  }));
}

export interface SeriesListItem {
  id: number;
  name: string;
  slug: string;
  showCount: number;
  firstDate: string | null;
  lastDate: string | null;
}

export async function getSeriesList(): Promise<SeriesListItem[]> {
  const rows = await sql<
    Array<{ id: string; name: string; slug: string; show_count: number; first_date: string | null; last_date: string | null }>
  >`
    select s.id, s.name, s.slug,
      count(sh.id)::int as show_count,
      min(sh.date)::text as first_date,
      max(sh.date)::text as last_date
    from series s
    left join show_series ss on ss.series_id = s.id
    left join shows sh on sh.id = ss.show_id
    group by s.id
    order by max(sh.date) desc nulls first, s.name asc
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    slug: r.slug,
    showCount: r.show_count,
    firstDate: r.first_date,
    lastDate: r.last_date,
  }));
}

export interface SeriesProfile {
  id: number;
  name: string;
  slug: string;
  tagline: string | null;
  description: string;
  flyer: string | null;
}

type SeriesRow = {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  description_markdown: string;
  flyer: string | null;
};

function toProfile(row: SeriesRow): SeriesProfile {
  return {
    id: Number(row.id),
    name: row.name,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description_markdown,
    flyer: row.flyer,
  };
}

export async function getSeriesProfile(id: number): Promise<SeriesProfile | null> {
  const [row] = await sql<SeriesRow[]>`
    select id, name, slug, tagline, description_markdown, flyer from series where id = ${id}
  `;
  return row ? toProfile(row) : null;
}

export async function getSeriesBySlug(slug: string): Promise<SeriesProfile | null> {
  const [row] = await sql<SeriesRow[]>`
    select id, name, slug, tagline, description_markdown, flyer from series where slug = ${slug.toLowerCase()}
  `;
  return row ? toProfile(row) : null;
}

export interface SeriesShow {
  id: number;
  slug: string;
  title: string;
  date: string;
  nightNumber: number | null;
  status: 'scheduled' | 'cancelled' | 'postponed';
}

// The series' nights in date order (night number breaks a same-day tie).
export async function getSeriesShows(seriesId: number): Promise<SeriesShow[]> {
  const rows = await sql<
    Array<{ id: string; slug: string; title: string; date: string; night_number: number | null; status: SeriesShow['status'] }>
  >`
    select sh.id, sh.slug, sh.title, sh.date::text as date, ss.night_number, sh.status
    from show_series ss
    join shows sh on sh.id = ss.show_id
    where ss.series_id = ${seriesId}
    order by sh.date asc, ss.night_number asc nulls last, sh.id asc
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    slug: r.slug,
    title: r.title,
    date: r.date,
    nightNumber: r.night_number,
    status: r.status,
  }));
}

// ---- show form input -------------------------------------------------------------

export interface SeriesMembershipInput {
  seriesId: number;
  nightNumber: number | null;
}

// The show form sends `series: [{ seriesId, nightNumber }]`. undefined = not
// sent (leave memberships alone); 'invalid' = reject the save.
export function parseSeriesMemberships(input: unknown): SeriesMembershipInput[] | undefined | 'invalid' {
  if (input === undefined) return undefined;
  if (!Array.isArray(input)) return 'invalid';
  const out: SeriesMembershipInput[] = [];
  const seen = new Set<number>();
  for (const item of input) {
    const seriesId = Number(item?.seriesId);
    if (!Number.isInteger(seriesId) || seriesId <= 0) return 'invalid';
    const raw = item?.nightNumber;
    const nightNumber = raw === null || raw === undefined || raw === '' ? null : Number(raw);
    if (nightNumber !== null && (!Number.isInteger(nightNumber) || nightNumber <= 0)) return 'invalid';
    if (seen.has(seriesId)) continue;
    seen.add(seriesId);
    out.push({ seriesId, nightNumber });
  }
  return out;
}

// Replaces a show's memberships. Pass the transaction it saves in. An unknown
// series id fails the insert (FK show_series_series_id_fkey).
export async function setShowSeries(
  showId: number,
  memberships: SeriesMembershipInput[],
  tx: postgres.TransactionSql
): Promise<void> {
  await tx`delete from show_series where show_id = ${showId}`;
  for (const m of memberships) {
    await tx`
      insert into show_series (show_id, series_id, night_number)
      values (${showId}, ${m.seriesId}, ${m.nightNumber})
    `;
  }
}

// For the admin show form: the show's memberships.
export async function getShowSeriesMemberships(showId: number): Promise<SeriesMembershipInput[]> {
  const rows = await sql<Array<{ series_id: string; night_number: number | null }>>`
    select series_id, night_number from show_series where show_id = ${showId} order by created_at, series_id
  `;
  return rows.map((r) => ({ seriesId: Number(r.series_id), nightNumber: r.night_number }));
}

// ---- public -------------------------------------------------------------------

export interface SeriesNight {
  id: number;
  catalogueId: string;
  date: string;
  nightNumber: number | null;
}

// A series' nights the public may see, in date order: past nights and
// announced upcoming ones (lib/nights isPrivateBooking is the same rule).
// `nightDate` is today's night (getNightDateCentral).
async function getPublicSeriesNights(seriesId: number, nightDate: string): Promise<SeriesNight[]> {
  const rows = await sql<Array<{ id: string; catalogue_id: string; date: string; night_number: number | null }>>`
    select sh.id, sh.catalogue_id, sh.date::text as date, ss.night_number
    from show_series ss
    join shows sh on sh.id = ss.show_id
    where ss.series_id = ${seriesId}
      and (sh.announced or sh.date < ${nightDate})
    order by sh.date asc, ss.night_number asc nulls last, sh.id asc
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    catalogueId: r.catalogue_id,
    date: r.date,
    nightNumber: r.night_number,
  }));
}

export interface SeriesContext {
  name: string;
  slug: string;
  // "Night 2 of 4": the stored night number, else the night's place in order.
  // 0 = not numbered here (an admin viewing an unannounced night).
  number: number;
  total: number;
  prev: { catalogueId: string; number: number } | null;
  next: { catalogueId: string; number: number } | null;
}

// The "Part of WINTER SHINDIG · Night 2 of 4" line for one of the show's series.
export async function getSeriesContext(
  showId: number,
  membership: ShowSeries,
  nightDate: string
): Promise<SeriesContext> {
  const nights = await getPublicSeriesNights(membership.seriesId, nightDate);
  const numbered = nights.map((n, i) => ({ ...n, number: n.nightNumber ?? i + 1 }));
  // Show.id is typed number but bigint ids arrive as strings at runtime.
  const i = numbered.findIndex((n) => n.id === Number(showId));
  const base = { name: membership.name, slug: membership.slug };
  if (i === -1) return { ...base, number: 0, total: numbered.length, prev: null, next: null };
  const pick = (n: (typeof numbered)[number] | undefined) => (n ? { catalogueId: n.catalogueId, number: n.number } : null);
  return {
    ...base,
    number: numbered[i].number,
    total: Math.max(numbered.length, ...numbered.map((n) => n.number)),
    prev: pick(numbered[i - 1]),
    next: pick(numbered[i + 1]),
  };
}

// Series with at least one public night, for the sitemap.
export async function getPublicSeriesSlugs(nightDate: string): Promise<string[]> {
  const rows = await sql<Array<{ slug: string }>>`
    select s.slug from series s
    where exists (
      select 1 from show_series ss
      join shows sh on sh.id = ss.show_id
      where ss.series_id = s.id and (sh.announced or sh.date < ${nightDate})
    )
    order by s.slug
  `;
  return rows.map((r) => r.slug);
}
