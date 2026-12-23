import { NextResponse } from 'next/server';
import { getSavedScheduleRows } from '@/lib/advance';
import { getAllBandSlugs } from '@/lib/bands';
import { billedName } from '@/lib/catalogue';
import { sql } from '@/lib/db';
import { isPrivateBooking, nightState } from '@/lib/nights';
import { setStartsFromSchedule } from '@/lib/schedule-board';
import {
  bandsJoinFragment,
  getNightDateCentral,
  NIGHT_ENDS_AT_HOUR,
  normalizePhotosInput,
  seriesJoinFragment,
  type Show,
} from '@/lib/shows';
import { checkScriptToken, toScriptShow, type ScriptShow, type ScriptStatus } from './shared';

// Reads for the script API. Every show has a date (shows.date is not null), so
// every draft already has a BH id; it can change until the show is announced.

type Row = Pick<Show, 'date' | 'title' | 'status' | 'announced' | 'bands' | 'series'> & {
  id: string;
  catalogueId: string;
  flyer: string | null;
  photos: unknown;
  updatedAt: Date;
};

// The show's columns, with updatedAt = the last time anything in the output
// changed: the show itself, a band or series on it (a rename), its Day of
// schedule (set times), or the night ending, which turns it past with no write.
// The end matches getNightDateCentral: 5 hours after the next Central midnight.
function showQuery() {
  return sql`
    select shows.id, catalogue_id as "catalogueId", date::text as date, title, status, announced,
      flyer, photos, changed.at as "updatedAt", ${bandsJoinFragment()}, ${seriesJoinFragment()}
    from shows
    cross join lateral (
      select (shows.date + 1)::timestamp at time zone 'America/Chicago'
        + make_interval(hours => ${NIGHT_ENDS_AT_HOUR}::int) as at
    ) ended
    cross join lateral (
      select greatest(
        shows.updated_at,
        (select max(b.updated_at) from show_bands sb join bands b on b.id = sb.band_id where sb.show_id = shows.id),
        (select max(se.updated_at) from show_series ss join series se on se.id = ss.series_id where ss.show_id = shows.id),
        (select a.updated_at from show_advances a where a.show_id = shows.id),
        case when ended.at <= now() then ended.at end
      ) as at
    ) changed
  `;
}

// Upcoming includes tonight, until 5am Central the morning after. A postponed
// night didn't happen either, so it reads as cancelled; its new date is its
// own show.
function statusOf(show: Row, nightDate: string): ScriptStatus {
  const state = nightState(show, nightDate);
  if (state === 'cancelled' || state === 'postponed') return 'cancelled';
  // A private show that has happened is still 'past' to the scripts.
  if (state === 'archived') return 'past';
  return isPrivateBooking(show) ? 'draft' : 'upcoming';
}

function toOutput(row: Row, bandSlugs: Map<number, string>, setStarts?: Array<string | null | undefined>): ScriptShow {
  const show = { ...row, flyer: row.flyer ?? undefined, photos: normalizePhotosInput(row.photos) };
  return toScriptShow(show, statusOf(row, getNightDateCentral()), bandSlugs, setStarts);
}

export type ScriptShowList = {
  /** Pass back as ?updated_since= on the next poll. */
  next_updated_since: string;
  shows: ScriptShow[];
};

export async function listScriptShows(since: string | null, updatedSince: string | null): Promise<ScriptShowList> {
  // Read before the shows, and a minute back: updated_at is when a save began,
  // so one still committing now would otherwise fall between two polls.
  const [{ next }] = await sql<Array<{ next: Date }>>`select now() - interval '1 minute' as next`;
  const rows = await sql<Row[]>`
    ${showQuery()}
    where (${since}::date is null or shows.date >= ${since}::date)
      and (${updatedSince}::timestamptz is null or changed.at >= ${updatedSince}::timestamptz)
    order by shows.date, catalogue_id
  `;
  const bandSlugs = rows.length > 0 ? await getAllBandSlugs() : new Map<number, string>();
  return { next_updated_since: next.toISOString(), shows: rows.map((row) => toOutput(row, bandSlugs)) };
}

export async function getScriptShow(catalogueId: string): Promise<ScriptShow | null> {
  const [show] = await sql<Row[]>`${showQuery()} where catalogue_id = ${catalogueId}`;
  if (!show) return null;

  const [schedule, bandSlugs] = await Promise.all([getSavedScheduleRows(Number(show.id)), getAllBandSlugs()]);
  // Same rule as the show page: the Day of schedule, else the lineup entry.
  const scheduled = setStartsFromSchedule(
    schedule,
    show.bands.map((b) => (typeof b === 'string' ? [b] : [billedName(b), b.name]))
  );
  return toOutput(
    show,
    bandSlugs,
    show.bands.map((b, i) => scheduled[i] ?? (typeof b === 'string' ? null : b.setStart))
  );
}

export function scriptJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

// Call first in every handler; a response back means refuse with it.
export function requireScriptToken(request: Request): NextResponse | null {
  const result = checkScriptToken(request.headers.get('authorization'), process.env.BH_SCRIPT_TOKEN);
  if (result === 'ok') return null;
  return result === 'unset'
    ? scriptJson({ error: 'BH_SCRIPT_TOKEN is not set' }, 503)
    : scriptJson({ error: 'Unauthorized' }, 401);
}
