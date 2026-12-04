import { sql } from './db';
import { getSeriesProfile, type SeriesProfile } from './series';
import { isPrivateBooking } from './nights';
import type { Show } from './shows';

// What the home page features (135_home_blocks.sql): the hero, normally the
// next show, and pinned cards under it. A block that's on but has nothing
// left to show (a series with no upcoming public night, a past show) resolves
// to null and drops off by itself, so nothing on the home page goes stale.
// With no live hero the page shows the next show, as it always has.

export type HomeBlock = {
  id: number;
  slot: 'hero' | 'pinned';
  kind: 'series' | 'show' | 'recently_announced';
  seriesId: number | null;
  showId: number | null;
  label: string | null;
  position: number;
};

type Row = {
  id: string;
  slot: HomeBlock['slot'];
  kind: HomeBlock['kind'];
  series_id: string | null;
  show_id: string | null;
  label: string | null;
  position: number;
};

export async function getHomeBlocks(): Promise<HomeBlock[]> {
  let rows: Row[];
  try {
    rows = await sql<Row[]>`
      select id, slot, kind, series_id, show_id, label, position
      from home_blocks
      order by slot, position, id
    `;
  } catch (err) {
    // A database the migration hasn't reached yet (staging-2027, a fresh dev
    // branch) has no table: the home page shows its default layout.
    if ((err as { code?: string }).code === '42P01') return [];
    throw err;
  }
  return rows.map((r) => ({
    id: Number(r.id),
    slot: r.slot,
    kind: r.kind,
    seriesId: r.series_id == null ? null : Number(r.series_id),
    showId: r.show_id == null ? null : Number(r.show_id),
    label: r.label,
    position: r.position,
  }));
}

// An upcoming night the public can see and that's going ahead.
function isLiveUpcoming(show: Show, nightDate: string): boolean {
  return show.date >= nightDate && show.status === 'scheduled' && !isPrivateBooking(show, nightDate);
}

export type HeroPick =
  | { kind: 'next' }
  | { kind: 'show'; label: string | null; show: Show }
  | {
      kind: 'series';
      label: string | null;
      series: SeriesProfile;
      // The series' public nights in date order, past ones included.
      nights: Array<{ show: Show; number: number }>;
    };

// `shows` is getAllShows(); `nightDate` is getNightDateCentral().
export async function resolveHero(blocks: HomeBlock[], shows: Show[], nightDate: string): Promise<HeroPick> {
  const block = blocks.find((b) => b.slot === 'hero');
  if (!block) return { kind: 'next' };

  if (block.kind === 'show') {
    // Show.id is typed number but bigint ids can arrive as strings.
    const show = shows.find((s) => Number(s.id) === block.showId);
    return show && isLiveUpcoming(show, nightDate) ? { kind: 'show', label: block.label, show } : { kind: 'next' };
  }

  if (block.kind === 'series' && block.seriesId != null) {
    const id = block.seriesId;
    const numberIn = (s: Show) => s.series.find((m) => m.seriesId === id)?.nightNumber;
    const members = shows
      .filter((s) => s.series.some((m) => m.seriesId === id) && !isPrivateBooking(s, nightDate))
      .sort((a, b) => a.date.localeCompare(b.date) || (numberIn(a) ?? 1e9) - (numberIn(b) ?? 1e9));
    if (!members.some((s) => isLiveUpcoming(s, nightDate))) return { kind: 'next' };
    const series = await getSeriesProfile(id);
    if (!series) return { kind: 'next' };
    // Same numbering as the series page: the stored night number, else the
    // night's place among the public nights.
    return {
      kind: 'series',
      label: block.label,
      series,
      nights: members.map((show, i) => ({ show, number: numberIn(show) ?? i + 1 })),
    };
  }

  return { kind: 'next' };
}

// ---- admin ------------------------------------------------------------------

export type HeroInput =
  | { kind: 'next' }
  | { kind: 'series'; seriesId: number; label: string | null }
  | { kind: 'show'; showId: number; label: string | null };

// The admin sends { kind, seriesId | showId, label }. null = reject.
export function parseHeroInput(body: unknown): HeroInput | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const label = typeof b.label === 'string' && b.label.trim() ? b.label.trim().slice(0, 60) : null;
  const id = (v: unknown) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  if (b.kind === 'next') return { kind: 'next' };
  if (b.kind === 'series') {
    const seriesId = id(b.seriesId);
    return seriesId ? { kind: 'series', seriesId, label } : null;
  }
  if (b.kind === 'show') {
    const showId = id(b.showId);
    return showId ? { kind: 'show', showId, label } : null;
  }
  return null;
}

// Replaces the hero: one row at most, none for the next show. An unknown
// series or show id fails the insert (its foreign key).
export async function setHero(input: HeroInput): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`delete from home_blocks where slot = 'hero'`;
    if (input.kind === 'series') {
      await tx`insert into home_blocks (slot, kind, series_id, label) values ('hero', 'series', ${input.seriesId}, ${input.label})`;
    } else if (input.kind === 'show') {
      await tx`insert into home_blocks (slot, kind, show_id, label) values ('hero', 'show', ${input.showId}, ${input.label})`;
    }
  });
}

// For a Feature on home button: is this series/show the hero, and if not,
// what is (a name for the confirm), or null for the next show.
export async function getHeroForButton(
  kind: 'series' | 'show',
  id: number
): Promise<{ featured: boolean; replacing: string | null }> {
  const hero = (await getHomeBlocks()).find((b) => b.slot === 'hero');
  if (!hero) return { featured: false, replacing: null };
  if ((kind === 'series' ? hero.seriesId : hero.showId) === id && hero.kind === kind) {
    return { featured: true, replacing: null };
  }
  const [row] =
    hero.kind === 'series'
      ? await sql<Array<{ name: string }>>`select name from series where id = ${hero.seriesId}`
      : await sql<Array<{ name: string }>>`select title as name from shows where id = ${hero.showId}`;
  return { featured: false, replacing: row ? `“${row.name}”` : 'what is featured now' };
}
