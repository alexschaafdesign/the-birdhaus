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
