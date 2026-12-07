import { NextResponse } from 'next/server';
import { getSavedScheduleRows } from '@/lib/advance';
import { getAllBandSlugs } from '@/lib/bands';
import { billedName } from '@/lib/catalogue';
import { sql } from '@/lib/db';
import { isPrivateBooking, nightState } from '@/lib/nights';
import { setStartsFromSchedule } from '@/lib/schedule-board';
import { bandsJoinFragment, getNightDateCentral, seriesJoinFragment, type Show } from '@/lib/shows';
import { checkScriptToken, toScriptShow, type ScriptShow, type ScriptStatus } from './shared';

// Reads for the script API. Unannounced upcoming shows are left out: until
// they're announced their date, and so their id, can still change.

type Row = Pick<Show, 'date' | 'title' | 'status' | 'announced' | 'bands' | 'series'> & {
  id: string;
  catalogueId: string;
};

// Upcoming includes tonight, until 5am Central the morning after.
function statusOf(show: Row, nightDate: string): ScriptStatus {
  const state = nightState(show, nightDate);
  if (state === 'tonight') return 'upcoming';
  return state === 'archived' ? 'past' : state;
}

export async function listScriptShows(since: string | null): Promise<ScriptShow[]> {
  const [rows, bandSlugs] = await Promise.all([
    sql<Row[]>`
      select id, catalogue_id as "catalogueId", date::text as date, title, status, announced,
        ${bandsJoinFragment()}, ${seriesJoinFragment()}
      from shows
      where ${since}::date is null or shows.date >= ${since}::date
      order by shows.date, catalogue_id
    `,
    getAllBandSlugs(),
  ]);
  const nightDate = getNightDateCentral();
  return rows
    .filter((show) => !isPrivateBooking(show, nightDate))
    .map((show) => toScriptShow(show, statusOf(show, nightDate), bandSlugs));
}

export async function getScriptShow(catalogueId: string): Promise<ScriptShow | null> {
  const [show] = await sql<Row[]>`
    select id, catalogue_id as "catalogueId", date::text as date, title, status, announced,
      ${bandsJoinFragment()}, ${seriesJoinFragment()}
    from shows
    where catalogue_id = ${catalogueId}
  `;
  const nightDate = getNightDateCentral();
  if (!show || isPrivateBooking(show, nightDate)) return null;

  const [schedule, bandSlugs] = await Promise.all([getSavedScheduleRows(Number(show.id)), getAllBandSlugs()]);
  // Same rule as the show page: the Day of schedule, else the lineup entry.
  const scheduled = setStartsFromSchedule(
    schedule,
    show.bands.map((b) => (typeof b === 'string' ? [b] : [billedName(b), b.name]))
  );
  const setStarts = show.bands.map((b, i) => scheduled[i] ?? (typeof b === 'string' ? null : b.setStart));
  return toScriptShow(show, statusOf(show, nightDate), bandSlugs, setStarts);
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
