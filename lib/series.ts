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
