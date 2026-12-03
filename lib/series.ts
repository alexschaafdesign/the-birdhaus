import { sql } from './db';

// Series (132_series.sql): a named run of shows, e.g. Winter Shindig. A series
// only groups shows; each night keeps its own lineup, tickets and settlement.
// shows.series_id points at the series, shows.series_number is "Night 2".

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
      (select max(sh.series_number) from shows sh where sh.series_id = s.id) as max_number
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
    left join shows sh on sh.series_id = s.id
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

export async function getSeriesProfile(id: number): Promise<SeriesProfile | null> {
  const [row] = await sql<
    Array<{ id: string; name: string; slug: string; tagline: string | null; description_markdown: string; flyer: string | null }>
  >`
    select id, name, slug, tagline, description_markdown, flyer from series where id = ${id}
  `;
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description_markdown,
    flyer: row.flyer,
  };
}

export interface SeriesShow {
  id: number;
  slug: string;
  title: string;
  date: string;
  seriesNumber: number | null;
  status: 'scheduled' | 'cancelled' | 'postponed';
}

// The series' nights in date order (night number breaks a same-day tie).
export async function getSeriesShows(seriesId: number): Promise<SeriesShow[]> {
  const rows = await sql<
    Array<{ id: string; slug: string; title: string; date: string; series_number: number | null; status: SeriesShow['status'] }>
  >`
    select id, slug, title, date::text as date, series_number, status
    from shows
    where series_id = ${seriesId}
    order by date asc, series_number asc nulls last, id asc
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    slug: r.slug,
    title: r.title,
    date: r.date,
    seriesNumber: r.series_number,
    status: r.status,
  }));
}

// Validates the show form's series fields. undefined = not sent (leave alone).
export function parseSeriesId(input: unknown): number | null | undefined | 'invalid' {
  if (input === undefined) return undefined;
  if (input === null || input === '') return null;
  const n = Number(input);
  return Number.isInteger(n) && n > 0 ? n : 'invalid';
}

export function parseSeriesNumber(input: unknown): number | null | undefined | 'invalid' {
  if (input === undefined) return undefined;
  if (input === null || input === '') return null;
  const n = Number(input);
  return Number.isInteger(n) && n > 0 ? n : 'invalid';
}

// ---- public -------------------------------------------------------------------

export interface PublicSeries {
  id: number;
  name: string;
  slug: string;
  tagline: string | null;
  description: string;
  flyer: string | null;
}

export async function getSeriesBySlug(slug: string): Promise<PublicSeries | null> {
  const [row] = await sql<
    Array<{ id: string; name: string; slug: string; tagline: string | null; description_markdown: string; flyer: string | null }>
  >`
    select id, name, slug, tagline, description_markdown, flyer from series where slug = ${slug.toLowerCase()}
  `;
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description_markdown,
    flyer: row.flyer,
  };
}

export interface SeriesNight {
  id: number;
  catalogueId: string;
  date: string;
  seriesNumber: number | null;
  status: 'scheduled' | 'cancelled' | 'postponed';
  announced: boolean;
}

// A series' nights the public may see, in date order: past nights and
// announced upcoming ones (lib/nights isPrivateBooking is the same rule).
// `nightDate` is today's night (getNightDateCentral).
export async function getPublicSeriesNights(seriesId: number, nightDate: string): Promise<SeriesNight[]> {
  const rows = await sql<
    Array<{ id: string; catalogue_id: string; date: string; series_number: number | null; status: SeriesNight['status']; announced: boolean }>
  >`
    select id, catalogue_id, date::text as date, series_number, status, announced
    from shows
    where series_id = ${seriesId}
      and (announced or date < ${nightDate})
    order by date asc, series_number asc nulls last, id asc
  `;
  return rows.map((r) => ({
    id: Number(r.id),
    catalogueId: r.catalogue_id,
    date: r.date,
    seriesNumber: r.series_number,
    status: r.status,
    announced: r.announced,
  }));
}

export interface SeriesContext {
  name: string;
  slug: string;
  // "Night 2 of 4": the stored night number, else the night's place in order.
  number: number;
  total: number;
  prev: { catalogueId: string; number: number } | null;
  next: { catalogueId: string; number: number } | null;
}

// The "Part of WINTER SHINDIG · Night 2 of 4" line on a show page.
export async function getSeriesContext(
  show: { id: number; seriesId?: number },
  nightDate: string
): Promise<SeriesContext | null> {
  if (show.seriesId == null) return null;
  const [series] = await sql<Array<{ name: string; slug: string }>>`
    select name, slug from series where id = ${show.seriesId}
  `;
  if (!series) return null;
  const nights = await getPublicSeriesNights(show.seriesId, nightDate);
  const numbered = nights.map((n, i) => ({ ...n, number: n.seriesNumber ?? i + 1 }));
  // Show.id is typed number but bigint ids arrive as strings at runtime.
  const i = numbered.findIndex((n) => n.id === Number(show.id));
  // An admin looking at an unannounced night: it isn't in the public list.
  if (i === -1) {
    return { name: series.name, slug: series.slug, number: 0, total: numbered.length, prev: null, next: null };
  }
  const pick = (n: (typeof numbered)[number] | undefined) => (n ? { catalogueId: n.catalogueId, number: n.number } : null);
  return {
    name: series.name,
    slug: series.slug,
    number: numbered[i].number,
    total: Math.max(numbered.length, ...numbered.map((n) => n.number)),
    prev: pick(numbered[i - 1]),
    next: pick(numbered[i + 1]),
  };
}

// id → name, for labelling home-page rows.
export async function getSeriesNames(): Promise<Map<number, string>> {
  const rows = await sql<Array<{ id: string; name: string }>>`select id, name from series`;
  return new Map(rows.map((r) => [Number(r.id), r.name]));
}

// Series with at least one public night, for the sitemap.
export async function getPublicSeriesSlugs(nightDate: string): Promise<string[]> {
  const rows = await sql<Array<{ slug: string }>>`
    select s.slug from series s
    where exists (
      select 1 from shows sh
      where sh.series_id = s.id and (sh.announced or sh.date < ${nightDate})
    )
    order by s.slug
  `;
  return rows.map((r) => r.slug);
}
