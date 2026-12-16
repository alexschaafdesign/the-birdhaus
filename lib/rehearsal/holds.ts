import { sql } from '../db';
import { wallTimeToUtc } from '../local-time.ts';
import { TIME_ZONE, addDays } from './availability.ts';
import { lockBookings, bufferClash } from './booking-lock';

// Holds: a rehearsal Alex adds on the Rehearsal calendar for a band typed in
// by name, without signing the band up (no rehearsal_bands row, no email, no
// payment). It closes that time to bands booking, like a block, but shows as
// a rehearsal and never marks a day Blocked for shows. Added and removed on
// the Rehearsal calendar's day drawer.

export interface Hold {
  id: number;
  bandName: string;
  start: Date;
  end: Date;
  note: string;
}

export async function listHolds(from: Date, to: Date): Promise<Hold[]> {
  return sql<Hold[]>`
    select id::int as id, band_name as "bandName", starts_at as start, ends_at as "end", note
    from rehearsal_holds
    where ends_at > ${from} and starts_at < ${to}
    order by starts_at
  `;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// { bandName, date: YYYY-MM-DD, from: HH:MM, to: HH:MM ('00:00' = midnight), note }
export function parseHold(body: unknown): Result<Omit<Hold, 'id'>> {
  const b = (body ?? {}) as Record<string, unknown>;
  const bandName = typeof b.bandName === 'string' ? b.bandName.trim().slice(0, 200) : '';
  if (!bandName) return { ok: false, error: 'Type the band’s name.' };
  const date = String(b.date ?? '');
  if (!DATE.test(date)) return { ok: false, error: 'Pick a day.' };
  const from = String(b.from ?? '');
  const to = String(b.to ?? '');
  if (!TIME.test(from) || !TIME.test(to)) return { ok: false, error: 'Pick a start and end time.' };
  const [fh, fm] = from.split(':').map(Number);
  const [th, tm] = to.split(':').map(Number);
  const start = wallTimeToUtc(date, fh, fm, TIME_ZONE);
  const end = to === '00:00' ? wallTimeToUtc(addDays(date, 1), 0, 0, TIME_ZONE) : wallTimeToUtc(date, th, tm, TIME_ZONE);
  if (end <= start) return { ok: false, error: 'The end has to be after the start.' };
  const note = typeof b.note === 'string' ? b.note.trim().slice(0, 2000) : '';
  return { ok: true, value: { bandName, start, end, note } };
}

export type HoldOutcome = { ok: true; id: number } | { ok: false; error: string; status: number };

// Same hard stop as an admin booking: can't overlap a live booking or
// another hold. Taken under the bookings lock so a band request can't land
// in the same slot at the same moment.
export async function createHold(v: Omit<Hold, 'id'>, now = new Date()): Promise<HoldOutcome> {
  try {
    return await sql.begin(async (tx) => {
      await lockBookings(tx);
      if (await bufferClash(tx, v.start, v.end, 0, now)) {
        return { ok: false as const, status: 409, error: 'That overlaps a booking. Pick a different time.' };
      }
      const [r] = await tx<{ id: number }[]>`
        insert into rehearsal_holds (band_name, starts_at, ends_at, note)
        values (${v.bandName}, ${v.start}, ${v.end}, ${v.note})
        returning id::int as id
      `;
      return { ok: true as const, id: r.id };
    });
  } catch (e) {
    if ((e as { code?: string }).code === '23P01') {
      return { ok: false, status: 409, error: 'That overlaps another rehearsal. Pick a different time.' };
    }
    throw e;
  }
}

export async function deleteHold(id: number): Promise<boolean> {
  const rows = await sql`delete from rehearsal_holds where id = ${id} returning id`;
  return rows.length > 0;
}
