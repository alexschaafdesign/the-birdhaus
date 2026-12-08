import { randomBytes } from 'node:crypto';
import { sql } from './db';
import { SITE_URL } from './site';
import { parseLocalTime, wallTimeToUtc } from './local-time';
import { STREAM_INFO } from './producing/shared';
import type { BlockCategory } from './rehearsal/blackouts';
import { bookingsBetween, displayStatus } from './rehearsal/decisions';
import { listHolds, type Hold } from './rehearsal/holds';

// The master calendar (/admin/calendar) as an iCalendar feed for Apple
// Calendar & co: shows, Booking's day titles/notepads and open dates,
// rehearsals and blocks. It began as the Booking feed, so the token table and
// URL keep the booking name (existing subscriptions keep working). See
// scripts/migrations/105_booking_calendar_feed.sql for the token model.

const TIME_ZONE = 'America/Chicago';
const SHOW_DURATION_HOURS = 4; // same window the Square sync uses (7pm doors → 11pm)
const PAST_DAYS = 90;

function newToken() {
  return randomBytes(24).toString('base64url');
}

export function feedUrl(token: string) {
  return `${SITE_URL}/api/booking-calendar/${token}.ics`;
}

// The live token, minting one on first use.
export async function getOrCreateFeedToken(): Promise<string> {
  const [live] = await sql<{ token: string }[]>`
    select token from booking_calendar_feeds where revoked_at is null
  `;
  if (live) return live.token;
  const [row] = await sql<{ token: string }[]>`
    insert into booking_calendar_feeds (token) values (${newToken()})
    on conflict do nothing
    returning token
  `;
  if (row) return row.token;
  // Lost a race with a concurrent first visit — use the winner's token.
  const [winner] = await sql<{ token: string }[]>`
    select token from booking_calendar_feeds where revoked_at is null
  `;
  return winner.token;
}

export async function resetFeedToken(): Promise<string> {
  return sql.begin(async (tx) => {
    await tx`update booking_calendar_feeds set revoked_at = now() where revoked_at is null`;
    const [row] = await tx<{ token: string }[]>`
      insert into booking_calendar_feeds (token) values (${newToken()}) returning token
    `;
    return row.token;
  });
}

export async function isLiveFeedToken(token: string): Promise<boolean> {
  if (token.length < 32) return false;
  const [row] = await sql`
    select 1 as ok from booking_calendar_feeds where token = ${token} and revoked_at is null
  `;
  return Boolean(row);
}

// --- iCalendar text ---------------------------------------------------------

function escapeText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// RFC 5545: lines over 75 octets fold onto continuation lines starting with a
// space. Split on code points so multi-byte characters stay intact.
function foldLine(line: string) {
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    if (bytes + size > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
}

function utcStamp(date: Date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function dateValue(isoDate: string) {
  return isoDate.replace(/-/g, '');
}

function nextDay(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

interface FeedShow {
  id: number;
  title: string;
  date: string;
  announced: boolean;
  doors_time: string | null;
  show_time: string | null;
}

interface FeedDay {
  date: string;
  title: string;
  notepad: string;
}

interface FeedRehearsal {
  tour: boolean;
  id: number;
  bandName: string;
  start: Date;
  end: Date;
  pending: boolean;
  conflict: boolean;
}

interface FeedBlock {
  id: number;
  start: Date;
  end: Date;
  note: string;
  appliesTo: 'all' | 'shows';
  category: BlockCategory;
}

function showEvent(show: FeedShow, stamp: string): string[] {
  const local = parseLocalTime(show.doors_time) ?? parseLocalTime(show.show_time);
  const summary = show.announced ? show.title : `Draft: ${show.title}`;
  const times = [show.doors_time && `Doors ${show.doors_time}`, show.show_time && `Show ${show.show_time}`]
    .filter(Boolean)
    .join(' · ');
  const lines = ['BEGIN:VEVENT', `UID:show-${show.id}@thebirdhaus.org`, `DTSTAMP:${stamp}`];
  if (local) {
    const start = wallTimeToUtc(show.date, local.hour, local.minute, TIME_ZONE);
    const end = new Date(start.getTime() + SHOW_DURATION_HOURS * 3_600_000);
    lines.push(`DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(end)}`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${dateValue(show.date)}`, `DTEND;VALUE=DATE:${dateValue(nextDay(show.date))}`);
  }
  lines.push(`SUMMARY:${escapeText(summary)}`);
  if (times) lines.push(`DESCRIPTION:${escapeText(times)}`);
  lines.push(`URL:${SITE_URL}/admin/shows/${show.id}`, 'END:VEVENT');
  return lines;
}

function dayEvent(day: FeedDay, stamp: string): string[] {
  const lines = [
    'BEGIN:VEVENT',
    `UID:booking-day-${day.date}@thebirdhaus.org`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dateValue(day.date)}`,
    `DTEND;VALUE=DATE:${dateValue(nextDay(day.date))}`,
    // Notes don't mark the day busy; blocks do (blockEvent).
    `SUMMARY:${escapeText(day.title || 'Booking notes')}`,
    'TRANSP:TRANSPARENT',
  ];
  if (day.notepad.trim()) lines.push(`DESCRIPTION:${escapeText(day.notepad)}`);
  lines.push(`URL:${SITE_URL}/admin/booking`, 'END:VEVENT');
  return lines;
}

// "Open for a show" (marked available in Booking). Doesn't mark you busy.
function openEvent(date: string, stamp: string): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:open-${date}@thebirdhaus.org`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dateValue(date)}`,
    `DTEND;VALUE=DATE:${dateValue(nextDay(date))}`,
    'SUMMARY:Open for a show',
    'TRANSP:TRANSPARENT',
    `URL:${SITE_URL}/admin/booking?date=${date}`,
    'END:VEVENT',
  ];
}

// Pending and confirmed rehearsal bookings, as the master Calendar shows them.
// Band names only: gear, rates and payment stay in the Rehearsal feed.
function rehearsalEvent(r: FeedRehearsal, stamp: string): string[] {
  const prefix = `${r.conflict ? '⚠ ' : ''}${r.tour ? (r.pending ? 'Pending tour' : 'Tour') : r.pending ? 'Pending rehearsal' : 'Rehearsal'}`;
  return [
    'BEGIN:VEVENT',
    `UID:rehearsal-${r.id}-master@thebirdhaus.org`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${utcStamp(r.start)}`,
    `DTEND:${utcStamp(r.end)}`,
    `SUMMARY:${escapeText(`${prefix}: ${r.bandName}`)}`,
    `STATUS:${r.pending ? 'TENTATIVE' : 'CONFIRMED'}`,
    `URL:${SITE_URL}/admin/calendar?day=${chicagoDateOf(r.start)}`,
    'END:VEVENT',
  ];
}

// A rehearsal for a band that isn't signed up (lib/rehearsal/holds.ts).
function holdEvent(h: Hold, stamp: string): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:rehearsal-hold-${h.id}@thebirdhaus.org`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${utcStamp(h.start)}`,
    `DTEND:${utcStamp(h.end)}`,
    `SUMMARY:${escapeText(`Rehearsal: ${h.bandName}`)}`,
    ...(h.note ? [`DESCRIPTION:${escapeText(h.note)}`] : []),
    'STATUS:CONFIRMED',
    `URL:${SITE_URL}/admin/calendar?day=${chicagoDateOf(h.start)}`,
    'END:VEVENT',
  ];
}

// A block from the master Calendar. Whole Chicago days go out as all-day
// events; anything else as timed.
function blockEvent(block: FeedBlock, stamp: string): string[] {
  const startDay = chicagoDateOf(block.start);
  const endDay = chicagoDateOf(block.end);
  const wholeDays =
    block.start.getTime() === wallTimeToUtc(startDay, 0, 0, TIME_ZONE).getTime() &&
    block.end.getTime() === wallTimeToUtc(endDay, 0, 0, TIME_ZONE).getTime();
  const lines = ['BEGIN:VEVENT', `UID:block-${block.id}@thebirdhaus.org`, `DTSTAMP:${stamp}`];
  if (wholeDays) lines.push(`DTSTART;VALUE=DATE:${dateValue(startDay)}`, `DTEND;VALUE=DATE:${dateValue(endDay)}`);
  else lines.push(`DTSTART:${utcStamp(block.start)}`, `DTEND:${utcStamp(block.end)}`);
  lines.push(
    `SUMMARY:${escapeText(
      `${block.category !== 'block' ? STREAM_INFO[block.category].label : block.appliesTo === 'shows' ? 'Blocked for shows' : 'Blocked'}${block.note ? `: ${block.note}` : ''}`,
    )}`,
    'TRANSP:OPAQUE',
    `URL:${SITE_URL}/admin/calendar`,
    'END:VEVENT',
  );
  return lines;
}

function chicagoDateOf(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export async function buildBookingFeed(today: string): Promise<string> {
  const [y, m, d] = today.split('-').map(Number);
  const since = new Date(Date.UTC(y, m - 1, d - PAST_DAYS)).toISOString().slice(0, 10);

  const now = new Date();
  const [shows, days, open, rehearsals, blocks, holds] = await Promise.all([
    sql<FeedShow[]>`
      select id, title, date::text as date, announced, doors_time, show_time
      from shows
      where status = 'scheduled' and date >= ${since}
      order by date asc
    `,
    sql<FeedDay[]>`
      select date::text as date, title, notepad
      from booking_days
      where date >= ${since} and (title <> '' or notepad <> '')
      order by date asc
    `,
    sql<{ date: string }[]>`
      select date::text as date from available_dates
      where date >= ${since}
      order by date asc
    `,
    bookingsBetween(wallTimeToUtc(since, 0, 0, TIME_ZONE), new Date(Date.UTC(y + 5, m - 1, d))),
    sql<FeedBlock[]>`
      select id::int as id, starts_at as start, ends_at as "end", note, applies_to as "appliesTo", category
      from rehearsal_blackouts
      where ends_at >= ${since}::date
      order by starts_at asc
    `,
    listHolds(wallTimeToUtc(since, 0, 0, TIME_ZONE), new Date(Date.UTC(y + 5, m - 1, d))),
  ]);

  const stamp = utcStamp(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//the BIRDHAUS//Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Birdhaus Calendar',
    `X-WR-TIMEZONE:${TIME_ZONE}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...shows.flatMap((show) => showEvent({ ...show, id: Number(show.id) }, stamp)),
    ...days.flatMap((day) => dayEvent(day, stamp)),
    ...open.map((o) => o.date).filter((date) => !shows.some((s) => s.date === date)).flatMap((date) => openEvent(date, stamp)),
    ...rehearsals
      .map((b) => ({ b, shown: displayStatus(b, now) }))
      .filter(({ shown }) => shown === 'confirmed' || shown === 'pending')
      .flatMap(({ b, shown }) =>
        rehearsalEvent(
          { id: b.id, tour: b.kind === 'tour', bandName: b.bandName, start: b.startsAt, end: b.endsAt, pending: shown === 'pending', conflict: b.conflict },
          stamp,
        ),
      ),
    ...holds.flatMap((h) => holdEvent(h, stamp)),
    ...blocks.flatMap((block) => blockEvent(block, stamp)),
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
