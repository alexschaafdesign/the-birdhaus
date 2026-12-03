// Broadcast-identity formatting helpers for the /redesign homepage.
//
// Catalogue IDs follow the Birdhaus Catalogue Naming Spec (Rev. C). BH ids are
// NOT stored on shows — they're derived from the show date (BH-YYMMDD). A night
// in the Fresh Cuts series carries an FC tag alongside its BH id, never merged:
// "BH-260725 · FC 010". Song-a-day editions (SAD-###) are minted and owned by
// Songhaus, not this site (spec Rev. C, amended 2026-10-11). SC-### is retired.
//
// RH-YYMMDD (sanctioned 2026-11-13): a rehearsal-space booking, by the Chicago
// date it starts. Same suffix rule as BH: the second, third… booking on a date
// is RH-YYMMDDb, RH-YYMMDDc (never "-2", which means a set number). Unlike BH,
// RH ids are minted and stored by the database (rehearsal_bookings trigger,
// migration 109) and never change. Also used as the Venmo memo prefix.

import type { Show, ShowSeries } from './shows';

// "2026-07-25" -> "BH-260725". Treats the date string positionally so it never
// depends on Date parsing / timezone (show.date is always "YYYY-MM-DD").
export function catalogueId(date: string): string {
  const [y, m, d] = date.split('-');
  return `BH-${y.slice(2)}${m}${d}`;
}

// A second (third…) event on the same date: BH-YYMMDDb, BH-YYMMDDc. `n` is the
// event's 0-based position among that date's events; the first has no suffix.
export function sameDateId(baseId: string, n: number): string {
  return n === 0 ? baseId : `${baseId}${String.fromCharCode(97 + n)}`;
}

// A set within a night, numbered in bill order from 1: "BH-261114-2".
export function setCatalogueId(nightId: string, order: number): string {
  return `${nightId}-${order}`;
}

// Fresh Cuts is a series (133_show_series.sql): a night in it is a Fresh Cuts
// installment, numbered by its night number in that series.
export const FRESH_CUTS_SLUG = 'fresh-cuts';

export function freshCutsNight(show: Pick<Show, 'series'>): ShowSeries | undefined {
  return show.series.find((m) => m.slug === FRESH_CUTS_SLUG);
}

export function isFreshCuts(show: Pick<Show, 'series'>): boolean {
  return freshCutsNight(show) !== undefined;
}

// Night 10 of Fresh Cuts -> "FC 010". Null for other nights, or a Fresh Cuts
// night with no number yet.
export function freshCutsTag(show: Pick<Show, 'series'>): string | null {
  const n = freshCutsNight(show)?.nightNumber;
  return n != null ? `FC ${String(n).padStart(3, '0')}` : null;
}

// The full catalogue field for a show: the BH id, plus the series tag when it's
// a Fresh Cuts night. "BH-260725 · FC 010" or just "BH-260815".
export function fullCatalogue(show: Show): string {
  const id = catalogueId(show.date);
  const tag = freshCutsTag(show);
  return tag ? `${id} · ${tag}` : id;
}

// "SAT 15 AUG 2026" — the header-band date style. Built positionally from the
// date parts so it prints the show's own calendar day regardless of viewer TZ.
export function broadcastDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const weekday = dt.toLocaleDateString('en-US', { weekday: 'short' });
  const month = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${weekday} ${String(d).padStart(2, '0')} ${month} ${y}`.toUpperCase();
}

// Short readout date for the compact schedule rows: "15 AUG".
export function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const month = new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short' });
  return `${String(d).padStart(2, '0')} ${month}`.toUpperCase();
}

// "7:30pm" / "7pm" / "8:00 PM" -> "19:30" / "19:00" / "20:00". For sorting and
// time maths; what people see is to12h. Returns the input untouched if it
// doesn't parse, rather than throwing.
export function to24h(time: string | undefined): string | null {
  if (!time) return null;
  const match = time.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]m)?$/i);
  if (!match) return time;
  let hour = Number(match[1]);
  const min = match[2] ?? '00';
  const ampm = match[3]?.toLowerCase();
  if (ampm === 'pm' && hour < 12) hour += 12;
  if (ampm === 'am' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:${min}`;
}

// How the site shows a time: "7pm" / "19:00" / "7:30 PM" -> "7PM" / "7PM" /
// "7:30PM" (on the hour, no :00). Stored times are usually 12-hour already;
// one with no am/pm is read as the evening, or after midnight for 1-5 (the
// same rule the running order sorts by). Returns the input untouched if it
// doesn't parse.
export function to12h(time: string | undefined): string | null {
  if (!time) return null;
  const match = time.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]m)?$/i);
  if (!match) return time;
  const hour = Number(match[1]);
  const min = match[2] ?? '00';
  if (hour > 23 || Number(min) > 59) return time;
  let ampm = match[3]?.toUpperCase();
  if (!ampm) ampm = hour >= 12 ? 'PM' : hour >= 1 && hour <= 5 ? 'AM' : hour === 0 ? 'AM' : 'PM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}${min === '00' ? '' : `:${min}`}${ampm}`;
}

// A lineup entry's name as billed on that show: its billed-as name (e.g. a
// solo set, "Alex Schaaf (Yellow Ostrich)") or else the band's own name.
export function billedName(band: Show['bands'][number]): string {
  if (typeof band === 'string') return band;
  return band.billedAs?.trim() || band.name;
}

// The title a show gets automatically from its lineup ("A · B · C"), the
// same rule the admin form uses until the title is edited.
export function lineupTitle(names: string[]): string {
  return names.map((x) => x.trim()).filter(Boolean).join(' · ');
}

// Whether a saved title is just the lineup spelled out: today's dotted form,
// the older "A, B, and C" one shows saved before the switch still carry, or
// the bare names, by billed or band name.
export function isLineupTitle(title: string, billed: string[], names: string[] = billed): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const legacy = (list: string[]) => {
    const n = list.map((x) => x.trim()).filter(Boolean);
    if (n.length <= 1) return n[0] ?? '';
    if (n.length === 2) return `${n[0]} and ${n[1]}`;
    return `${n.slice(0, -1).join(', ')}, and ${n[n.length - 1]}`;
  };
  const t = norm(title);
  return [billed, names].some((list) => t === norm(list.join(' ')) || t === norm(legacy(list)));
}

// The show's own title ("FRESH CUTS XI"), or null when it's only the lineup
// spelled out, which the lineup already shows.
export function namedTitle(show: Show): string | null {
  const title = show.title?.trim();
  if (!title) return null;
  const names = show.bands.map((b) => (typeof b === 'string' ? b : b.name));
  return isLineupTitle(title, bandNames(show), names) ? null : title;
}

// The lineup names, as billed, as a plain string[] regardless of which shape
// the show carries (older string[] rows vs the joined {name} objects).
export function bandNames(show: Show): string[] {
  return show.bands.map(billedName);
}
