import { sql } from './db';
import { getSeriesProfile, type SeriesProfile } from './series';
import { isPrivateBooking } from './nights';
import type { Show } from './shows';

// What the home page features (135_home_blocks.sql): the hero, normally the
// next show, and pinned cards under it. A block that's on but has nothing
// left to show (a series with no upcoming public night, a past show) resolves
// to null and drops off by itself, so nothing on the home page goes stale.
// With no live hero the page shows the next show, as it always has.
// A 'rotation' hero (143) holds a few shows and/or series; each visit shows
// one of the live ones at random (the page is rendered per request).

export type HomeBlockItem = { showId: number; seriesId: null } | { showId: null; seriesId: number };

export type HomeBlock = {
  id: number;
  slot: 'hero' | 'pinned';
  kind: 'series' | 'show' | 'recently_announced' | 'rotation';
  seriesId: number | null;
  showId: number | null;
  /** A rotation's picks, in the order they were chosen. Empty otherwise. */
  items: HomeBlockItem[];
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

const isMissingTable = (err: unknown) => (err as { code?: string }).code === '42P01';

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
    if (isMissingTable(err)) return [];
    throw err;
  }

  const items = new Map<number, HomeBlockItem[]>();
  if (rows.some((r) => r.kind === 'rotation')) {
    try {
      const list = await sql<Array<{ block_id: string; show_id: string | null; series_id: string | null }>>`
        select block_id, show_id, series_id from home_block_items order by block_id, position, id
      `;
      for (const it of list) {
        const item: HomeBlockItem =
          it.show_id != null
            ? { showId: Number(it.show_id), seriesId: null }
            : { showId: null, seriesId: Number(it.series_id) };
        const id = Number(it.block_id);
        items.set(id, [...(items.get(id) ?? []), item]);
      }
    } catch (err) {
      // Same as above, for a database without 143 yet.
      if (!isMissingTable(err)) throw err;
    }
  }

  return rows.map((r) => ({
    id: Number(r.id),
    slot: r.slot,
    kind: r.kind,
    seriesId: r.series_id == null ? null : Number(r.series_id),
    showId: r.show_id == null ? null : Number(r.show_id),
    items: items.get(Number(r.id)) ?? [],
    label: r.label,
    position: r.position,
  }));
}

// An upcoming night the public can see and that's going ahead.
function isLiveUpcoming(show: Show, nightDate: string): boolean {
  return show.date >= nightDate && show.status === 'scheduled' && !isPrivateBooking(show, nightDate);
}

type ShowPick = { kind: 'show'; label: string | null; show: Show };
type SeriesPick = {
  kind: 'series';
  label: string | null;
  series: SeriesProfile;
  // The series' public nights in date order, past ones included.
  nights: Array<{ show: Show; number: number }>;
};

export type HeroPick = { kind: 'next' } | ShowPick | SeriesPick;

// Show.id is typed number but bigint ids can arrive as strings.
function pickShow(showId: number, label: string | null, shows: Show[], nightDate: string): ShowPick | null {
  const show = shows.find((s) => Number(s.id) === showId);
  return show && isLiveUpcoming(show, nightDate) ? { kind: 'show', label, show } : null;
}

// A series' public nights, or null when none of them is a live upcoming one.
function seriesNights(seriesId: number, shows: Show[], nightDate: string): SeriesPick['nights'] | null {
  const numberIn = (s: Show) => s.series.find((m) => m.seriesId === seriesId)?.nightNumber;
  const members = shows
    .filter((s) => s.series.some((m) => m.seriesId === seriesId) && !isPrivateBooking(s, nightDate))
    .sort((a, b) => a.date.localeCompare(b.date) || (numberIn(a) ?? 1e9) - (numberIn(b) ?? 1e9));
  if (!members.some((s) => isLiveUpcoming(s, nightDate))) return null;
  // Same numbering as the series page: the stored night number, else the
  // night's place among the public nights.
  return members.map((show, i) => ({ show, number: numberIn(show) ?? i + 1 }));
}

async function pickSeries(
  seriesId: number,
  label: string | null,
  shows: Show[],
  nightDate: string
): Promise<SeriesPick | null> {
  const nights = seriesNights(seriesId, shows, nightDate);
  if (!nights) return null;
  const series = await getSeriesProfile(seriesId);
  return series ? { kind: 'series', label, series, nights } : null;
}

// `shows` is getAllShows(); `nightDate` is getNightDateCentral(). A rotation
// picks among its live items with `random` (a parameter for tests).
export async function resolveHero(
  blocks: HomeBlock[],
  shows: Show[],
  nightDate: string,
  random: () => number = Math.random
): Promise<HeroPick> {
  const block = blocks.find((b) => b.slot === 'hero');
  if (!block) return { kind: 'next' };

  if (block.kind === 'show' && block.showId != null) {
    return pickShow(block.showId, block.label, shows, nightDate) ?? { kind: 'next' };
  }
  if (block.kind === 'series' && block.seriesId != null) {
    return (await pickSeries(block.seriesId, block.label, shows, nightDate)) ?? { kind: 'next' };
  }
  if (block.kind === 'rotation') {
    const live = block.items.filter((it) =>
      it.showId != null ? pickShow(it.showId, null, shows, nightDate) : seriesNights(it.seriesId, shows, nightDate)
    );
    if (live.length === 0) return { kind: 'next' };
    const it = live[Math.floor(random() * live.length)];
    const pick =
      it.showId != null
        ? pickShow(it.showId, block.label, shows, nightDate)
        : await pickSeries(it.seriesId, block.label, shows, nightDate);
    return pick ?? { kind: 'next' };
  }
  return { kind: 'next' };
}

// ---- admin ------------------------------------------------------------------

export const ROTATION_MIN = 2;
export const ROTATION_MAX = 5;

export type HeroInput =
  | { kind: 'next' }
  | { kind: 'series'; seriesId: number; label: string | null }
  | { kind: 'show'; showId: number; label: string | null }
  | { kind: 'rotation'; items: HomeBlockItem[]; label: string | null };

// The admin sends { kind, seriesId | showId | items, label }. null = reject.
// A rotation's items are [{ showId } | { seriesId }], 2–5, repeats dropped.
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
  if (b.kind === 'rotation') {
    if (!Array.isArray(b.items)) return null;
    const items: HomeBlockItem[] = [];
    const seen = new Set<string>();
    for (const raw of b.items) {
      const r = (raw ?? {}) as Record<string, unknown>;
      const showId = r.showId != null ? id(r.showId) : null;
      const seriesId = r.seriesId != null ? id(r.seriesId) : null;
      if ((showId == null) === (seriesId == null)) return null;
      const key = showId != null ? `show:${showId}` : `series:${seriesId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(showId != null ? { showId, seriesId: null } : { showId: null, seriesId: seriesId as number });
    }
    if (items.length < ROTATION_MIN || items.length > ROTATION_MAX) return null;
    return { kind: 'rotation', items, label };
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
    } else if (input.kind === 'rotation') {
      const [block] = await tx<Array<{ id: string }>>`
        insert into home_blocks (slot, kind, label) values ('hero', 'rotation', ${input.label}) returning id
      `;
      for (const [position, it] of input.items.entries()) {
        await tx`
          insert into home_block_items (block_id, show_id, series_id, position)
          values (${block.id}, ${it.showId}, ${it.seriesId}, ${position})
        `;
      }
    }
  });
}

// For a Feature on home button: is this series/show the hero, and if not,
// what is (a name for the confirm), or null for the next show. `inRotation`:
// it's one of a rotation hero's picks.
export async function getHeroForButton(
  kind: 'series' | 'show',
  id: number
): Promise<{ featured: boolean; inRotation: boolean; replacing: string | null }> {
  const hero = (await getHomeBlocks()).find((b) => b.slot === 'hero');
  if (!hero) return { featured: false, inRotation: false, replacing: null };
  if (hero.kind === 'rotation') {
    const n = hero.items.length;
    return {
      featured: false,
      inRotation: hero.items.some((it) => (kind === 'show' ? it.showId : it.seriesId) === id),
      replacing: `the rotation of ${n} pick${n === 1 ? '' : 's'}`,
    };
  }
  if ((kind === 'series' ? hero.seriesId : hero.showId) === id && hero.kind === kind) {
    return { featured: true, inRotation: false, replacing: null };
  }
  const [row] =
    hero.kind === 'series'
      ? await sql<Array<{ name: string }>>`select name from series where id = ${hero.seriesId}`
      : await sql<Array<{ name: string }>>`select title as name from shows where id = ${hero.showId}`;
  return { featured: false, inRotation: false, replacing: row ? `“${row.name}”` : 'what is featured now' };
}
