import type { TransactionSql } from 'postgres';
import { sql } from '../db';
import { wallTimeToUtc } from '../local-time.ts';
import { TIME_ZONE, addDays, startOfChicagoDay } from './availability.ts';
import { isStream, type Stream } from '../producing/shared.ts';
import { bookingsByIds, type AdminBooking } from './decisions';

// Blocks: Alex's own "I'm not available" time, added and removed on the
// master admin Calendar (/admin/calendar). Producing and design sessions are
// also added, edited and removed on Studio → Producing / Design. The table keeps its
// original name, rehearsal_blackouts. A block that covers a whole day marks the
// day Blocked for shows (Booking, the open-dates preview, the booking .ics
// feed, the show form's warning). Booking's old per-day Not available was
// folded in by migration 122.
//
// appliesTo (migration 131): 'all' also closes the time for rehearsals;
// 'shows' doesn't (Alex out of town, bands still rehearse). Rehearsal
// availability reads only 'all' blocks.
//
// Adding an 'all' block over a confirmed rehearsal flags that booking as a
// conflict, never cancels it; Alex sees the warning right there, so it's also
// marked as already told.
//
// category (migrations 138, 142): 'producing' or 'design' marks a block as a
// session of that work (Studio → Producing / Design), optionally on one of its
// projects. It blocks time like any other.

export type BlockAppliesTo = 'all' | 'shows';
export type BlockCategory = 'block' | Stream;

export interface Blackout {
  id: number;
  start: Date;
  end: Date;
  note: string;
  appliesTo: BlockAppliesTo;
  category: BlockCategory;
  projectId: number | null;
  projectLabel: string | null; // "Artist · Title" for a session on a project
}

export async function listBlackouts(from: Date, to: Date): Promise<Blackout[]> {
  return sql<Blackout[]>`
    select b.id::int as id, b.starts_at as start, b.ends_at as "end", b.note, b.applies_to as "appliesTo",
           b.category, b.producing_project_id::int as "projectId",
           case when p.id is null then null when p.title = '' then p.artist else p.artist || ' · ' || p.title end as "projectLabel"
    from rehearsal_blackouts b
    left join producing_projects p on p.id = b.producing_project_id
    where b.ends_at > ${from} and b.starts_at < ${to}
    order by b.starts_at
  `;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface BlackoutInput {
  start: Date;
  end: Date;
  note: string;
  appliesTo: BlockAppliesTo;
  category: BlockCategory;
  projectId: number | null;
}

// { fromDate, toDate, allDay, fromTime, toTime, note, appliesTo, category, projectId } -> instants (Chicago).
export function parseBlackout(body: unknown): Result<BlackoutInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const fromDate = String(b.fromDate ?? '');
  const toDate = String(b.toDate || fromDate);
  if (!DATE.test(fromDate) || !DATE.test(toDate)) return { ok: false, error: 'Pick the dates.' };
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 500) : '';
  const appliesTo: BlockAppliesTo = b.appliesTo === 'shows' ? 'shows' : 'all';
  const category: BlockCategory = isStream(b.category) ? b.category : 'block';
  const projectId =
    category !== 'block' && typeof b.projectId === 'number' && Number.isInteger(b.projectId) && b.projectId > 0 ? b.projectId : null;
  let start: Date;
  let end: Date;
  if (b.allDay !== false) {
    start = wallTimeToUtc(fromDate, 0, 0, TIME_ZONE);
    end = wallTimeToUtc(addDays(toDate, 1), 0, 0, TIME_ZONE);
  } else {
    const ft = String(b.fromTime ?? '');
    const tt = String(b.toTime ?? '');
    if (!TIME.test(ft) || !TIME.test(tt)) return { ok: false, error: 'Pick a start and end time.' };
    const [fh, fm] = ft.split(':').map(Number);
    const [th, tm] = tt.split(':').map(Number);
    start = wallTimeToUtc(fromDate, fh, fm, TIME_ZONE);
    end = wallTimeToUtc(toDate, th, tm, TIME_ZONE);
  }
  if (end <= start) return { ok: false, error: 'The end has to be after the start.' };
  if (end.getTime() - start.getTime() > 366 * 86_400_000) return { ok: false, error: 'That’s longer than a year.' };
  return { ok: true, value: { start, end, note, appliesTo, category, projectId } };
}

// Flags the confirmed upcoming bookings a time overlaps; returns their ids.
async function flagOverlaps(tx: TransactionSql, start: Date, end: Date): Promise<number[]> {
  const rows = await tx<{ id: number }[]>`
    update rehearsal_bookings
    set conflict = true,
        conflict_reason = case when conflict_reason = '' then 'blackout' else conflict_reason end,
        conflict_flagged_at = coalesce(conflict_flagged_at, now()),
        conflict_notified_at = coalesce(conflict_notified_at, now()),
        updated_at = now()
    where status = 'confirmed' and ends_at > now() and starts_at < ${end} and ends_at > ${start}
    returning id::int as id
  `;
  return rows.map((r) => r.id);
}

// Creates the blackout; returns confirmed bookings it now overlaps (flagged).
// A shows-only block leaves rehearsals alone, so it flags nothing. A project
// from the other stream (or one just deleted) is dropped.
export async function createBlackout(v: BlackoutInput): Promise<AdminBooking[]> {
  const ids = await sql.begin(async (tx) => {
    await tx`
      insert into rehearsal_blackouts (starts_at, ends_at, note, applies_to, category, producing_project_id)
      values (${v.start}, ${v.end}, ${v.note}, ${v.appliesTo}, ${v.category},
              (select id from producing_projects where id = ${v.projectId} and stream = ${v.category}))
    `;
    if (v.appliesTo === 'shows') return [];
    return flagOverlaps(tx, v.start, v.end);
  });
  return bookingsByIds(ids);
}

// Edits a producing or design session in place: its time, note and project.
// What it blocks and which stream it's in stay as they were. Returns the
// confirmed bookings its new time overlaps (flagged, as when adding one), or
// null when there's no such session. Flags at the old time clear with the
// daily job, as when removing one.
export async function updateSession(
  id: number,
  v: Pick<BlackoutInput, 'start' | 'end' | 'note' | 'projectId'>,
): Promise<AdminBooking[] | null> {
  const ids = await sql.begin(async (tx) => {
    const [was] = await tx<{ start: Date; end: Date; appliesTo: BlockAppliesTo; category: BlockCategory }[]>`
      select starts_at as start, ends_at as "end", applies_to as "appliesTo", category
      from rehearsal_blackouts where id = ${id} and category <> 'block' for update
    `;
    if (!was) return null;
    await tx`
      update rehearsal_blackouts
      set starts_at = ${v.start}, ends_at = ${v.end}, note = ${v.note},
          producing_project_id = (select id from producing_projects where id = ${v.projectId} and stream = ${was.category})
      where id = ${id}
    `;
    const moved = was.start.getTime() !== v.start.getTime() || was.end.getTime() !== v.end.getTime();
    return moved && was.appliesTo === 'all' ? flagOverlaps(tx, v.start, v.end) : [];
  });
  return ids && bookingsByIds(ids);
}

// Removing a blackout doesn't clear flags by itself: the daily job re-checks
// everything and clears flags that no longer apply.
export async function deleteBlackout(id: number): Promise<boolean> {
  const rows = await sql`delete from rehearsal_blackouts where id = ${id} returning id`;
  return rows.length > 0;
}

// Whole days (Chicago) covered by a block between two dates, inclusive, with
// the covering blocks' notes: what "Blocked" means for show dates.
export async function blockedDays(fromDate: string, toDate: string): Promise<Map<string, string[]>> {
  const blocks = await listBlackouts(startOfChicagoDay(fromDate), startOfChicagoDay(addDays(toDate, 1)));
  const out = new Map<string, string[]>();
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
    const from = startOfChicagoDay(d);
    const to = startOfChicagoDay(addDays(d, 1));
    const covering = blocks.filter((b) => b.start <= from && b.end >= to);
    if (covering.length) out.set(d, covering.map((b) => b.note).filter(Boolean));
  }
  return out;
}
