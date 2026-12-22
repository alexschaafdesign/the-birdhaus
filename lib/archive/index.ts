import { SAMPLE_NIGHTS } from './fixtures';
import { getLiveNights } from './live';
import type { ArchiveSet, Night, Photo, SeriesFilter } from './types';

export type * from './types';

// Every archive night, newest first. `sample` swaps in the ?sample fixtures.
export async function getNights(sample: boolean): Promise<Night[]> {
  const nights = sample ? SAMPLE_NIGHTS : await getLiveNights();
  return [...nights].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export function seriesOf(night: Night): SeriesFilter {
  return night.freshCuts != null ? 'fc' : 'bh';
}

// The SeriesTick colour for a night: one tick per ID.
export function tickOf(night: Night): 'bh' | 'fc' {
  return seriesOf(night);
}

// "FC 010" for Fresh Cuts nights, else null.
export function seriesTag(night: Night): string | null {
  return night.freshCuts != null ? `FC ${String(night.freshCuts).padStart(3, '0')}` : null;
}

export function lineup(night: Night): string {
  return night.sets.map((s) => s.band).join(' · ') || night.title || '';
}

// Totals for the header: distinct bands (case-insensitive) and sets played.
export function archiveTotals(nights: Night[]): { bands: number; sets: number } {
  return {
    bands: new Set(nights.flatMap((n) => n.sets.map((s) => s.band.toLowerCase()))).size,
    sets: nights.reduce((sum, n) => sum + n.sets.length, 0),
  };
}

export function photoCount(night: Night): number {
  return (
    (night.media.photos?.length ?? 0) +
    night.sets.reduce((sum, s) => sum + (s.media.photos?.length ?? 0), 0)
  );
}

// The night's own photos, set by set in running order, then the untagged ones.
// A Cloudinary folder's photos aren't here (see ./folder-photos).
export function photosOf(night: Night): Photo[] {
  return [...night.sets.flatMap((s) => s.media.photos ?? []), ...(night.media.photos ?? [])];
}

// `count` items spread evenly across the list, in order, so a strip shows the
// whole night rather than its first few frames.
export function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  return Array.from({ length: count }, (_, i) => items[Math.floor((i * items.length) / count)]);
}

export function hasVideo(night: Night): boolean {
  return !!night.media.videos?.length || night.sets.some((s) => s.media.video);
}

// What a single set carries, for its one-line collapsed form: "photos only",
// "video · notes", or null when it has nothing of its own.
export function setSummary(set: ArchiveSet): string | null {
  const { video, moreVideos, audio, photos } = set.media;
  const parts = [
    video && (moreVideos?.length ? `${moreVideos.length + 1} videos` : 'video'),
    audio && 'audio',
    photos?.length && 'photos',
    set.notes && 'notes',
    set.releases?.length && 'release',
  ].filter((p): p is string => !!p);
  if (parts.length === 0) return null;
  return parts.length === 1 ? `${parts[0]} only` : parts.join(' · ');
}

export function hasSetMedia(set: ArchiveSet): boolean {
  return setSummary(set) !== null;
}

// Older / newer neighbours in the newest-first list.
export function neighbours(nights: Night[], id: string): { prev: Night | null; next: Night | null } {
  const i = nights.findIndex((n) => n.id === id);
  if (i === -1) return { prev: null, next: null };
  return { prev: nights[i + 1] ?? null, next: nights[i - 1] ?? null };
}

// The newest sets that have video, newest night first, running order within.
export function latestRecordings(nights: Night[], count: number): Array<{ night: Night; set: ArchiveSet }> {
  return nights
    .flatMap((night) =>
      [...night.sets].reverse().filter((s) => s.media.video).map((set) => ({ night, set }))
    )
    .slice(0, count);
}

// A band's other Birdhaus sets (newest first), matched on slug, else name.
export function otherSets(nights: Night[], night: Night, set: ArchiveSet): Array<{ night: Night; set: ArchiveSet }> {
  const same = (s: ArchiveSet) =>
    set.bandSlug ? s.bandSlug === set.bandSlug : s.band.toLowerCase() === set.band.toLowerCase();
  return nights
    .filter((n) => n.id !== night.id)
    .flatMap((n) => n.sets.filter(same).map((s) => ({ night: n, set: s })));
}

// ---- formatting (positional, never TZ-dependent, like lib/catalogue) ----

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// The ledger date: "FRI 4 SEP".
export function ledgerDate(night: Night): string {
  const [y, m, d] = night.date.split('-').map(Number);
  const weekday = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  return `${weekday} ${d} ${MONTHS[m - 1]}`;
}

// "00:31:12" timecode.
export function timecode(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

// Carry ?sample through links so the fixture set stays self-contained.
export function archiveHref(path: string, sample: boolean): string {
  if (!sample) return path;
  const [base, hash] = path.split('#');
  return `${base}${base.includes('?') ? '&' : '?'}sample${hash ? `#${hash}` : ''}`;
}
