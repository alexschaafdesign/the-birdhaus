import { sql } from '../db';
import { wallTimeToUtc } from '../local-time.ts';
import { TIME_ZONE, addDays } from './availability.ts';
import { clashesFor } from './availability-data';
import { lockBookings } from './booking-lock';
import { getRehearsalSettings } from './settings';
import { sendAdminCancelledEmail, sendApprovedEmail } from './emails';
import { syncSeriesStatus } from './decisions';
import type { PaymentMethod } from './decisions';
import type { BookingKind } from './request-rules.ts';
import { bandPrepay } from './bands';
import { syncFree, syncFreeForBookings } from './free-sessions-data';
import { closeOpenPayments } from './payment-links';
import { refundSession } from './payments';
import { dueAt, prepayPrice, settledStatus } from './prepay.ts';

// Alex adds a rehearsal himself from the admin Calendar: a band, a day and a
// time. It goes straight in as confirmed (no request step). Future sessions
// can email the band the usual "You're on" confirmation; past ones are just a
// record, optionally marked paid there and then. A tour (someone coming to see
// the space) goes in the same way, with no price, payment or gear.
//
// Admin overrides the band-side rules: any time, any length, the turnover
// buffer and blocks don't stop it (clashes are reported back). The only hard
// stop is the DB backstop: it can't overlap another live booking.

export type PaidAs = PaymentMethod | 'comped' | null;

export interface AdminBookingInput {
  kind: BookingKind;
  bandId: number;
  start: Date;
  end: Date;
  note: string;
  email: boolean; // send the confirmation (future sessions only)
  paid: PaidAs; // already paid (how), comped, or not yet
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const PAID: Array<Exclude<PaidAs, null>> = ['venmo', 'cash', 'square', 'comped'];

// date: YYYY-MM-DD, from/to: HH:MM ('00:00' as the end = midnight).
function parseWhen(b: Record<string, unknown>): Result<{ start: Date; end: Date }> {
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
  if (end.getTime() - start.getTime() > 24 * 3_600_000) return { ok: false, error: 'That’s longer than a day.' };
  return { ok: true, value: { start, end } };
}

function parseNote(b: Record<string, unknown>): string {
  return typeof b.note === 'string' ? b.note.trim().slice(0, 2000) : '';
}

// { kind?, bandId, date: YYYY-MM-DD, from: HH:MM, to: HH:MM ('00:00' = midnight), note, email, paid }
export function parseAdminBooking(body: unknown): Result<AdminBookingInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const bandId = Number(b.bandId);
  if (!Number.isInteger(bandId) || bandId <= 0) return { ok: false, error: 'Pick a band.' };
  const when = parseWhen(b);
  if (!when.ok) return when;
  const kind: BookingKind = b.kind === 'tour' ? 'tour' : 'rehearsal';
  const paid = kind === 'rehearsal' && PAID.includes(b.paid as Exclude<PaidAs, null>) ? (b.paid as Exclude<PaidAs, null>) : null;
  return { ok: true, value: { kind, bandId, ...when.value, note: parseNote(b), email: b.email === true, paid } };
}

export type AdminBookingOutcome =
  | { ok: true; id: number; catalogueId: string; emailed: boolean; past: boolean; clash: string[] }
  | { ok: false; error: string; status: number };

const REASON: Record<string, string> = {
  show: 'a show that day',
  unavailable_day: 'a Not available day',
  blackout: 'a block',
  busy: 'busy on your calendar',
};

export async function createAdminBooking(v: AdminBookingInput, now = new Date()): Promise<AdminBookingOutcome> {
  const [band] = await sql<{ id: number; gearNeeded: string[]; gearNotes: string }[]>`
    select id::int as id, default_gear_needed as "gearNeeded", default_gear_notes as "gearNotes"
    from rehearsal_bands where id = ${v.bandId}
  `;
  if (!band) return { ok: false, status: 404, error: 'That band wasn’t found.' };
  const settings = await getRehearsalSettings();
  const tour = v.kind === 'tour';
  // A band that pays through Square first; a session that's already been is just a record.
  const pre = tour || v.start <= now ? null : await bandPrepay(v.bandId);
  const price = pre
    ? prepayPrice(Math.round((v.end.getTime() - v.start.getTime()) / 60_000), pre.specialRateCents, settings)
    : settings.paymentsEnabled && !tour
      ? settings.priceCents
      : 0;
  const method: PaymentMethod = v.paid && v.paid !== 'comped' ? v.paid : pre ? 'square' : 'venmo';
  const past = v.start <= now;

  let row: { id: number; catalogueId: string };
  try {
    row = await sql.begin(async (tx) => {
      await lockBookings(tx);
      const [r] = await tx<{ id: number; catalogueId: string }[]>`
        insert into rehearsal_bookings
          (band_id, starts_at, ends_at, status, expires_at, decided_at, price_cents, payment_method,
           payment_status, payment_provider, paid_at, note, gear_needed, gear_notes, kind,
           prepay, due_at, paid_cents)
        values
          (${band.id}, ${v.start}, ${v.end}, 'confirmed', ${now}, ${now}, ${price}, ${method},
           ${v.paid === 'comped' ? 'comped' : v.paid ? 'paid' : 'unpaid'},
           ${v.paid && v.paid !== 'comped' ? v.paid : null}, ${v.paid && v.paid !== 'comped' ? now : null},
           ${v.note}, ${tour ? [] : band.gearNeeded}::text[], ${tour ? '' : band.gearNotes}, ${v.kind},
           ${Boolean(pre)}, ${pre ? dueAt(v.start, now) : null}, ${pre && v.paid && v.paid !== 'comped' ? price : 0})
        returning id::int as id, catalogue_id as "catalogueId"
      `;
      return r;
    });
  } catch (e) {
    // exclusion_violation: overlaps another pending/confirmed booking.
    if ((e as { code?: string }).code === '23P01') {
      return { ok: false, status: 409, error: 'That overlaps another booking. Pick a different time.' };
    }
    throw e;
  }
  await syncFree([band.id]);

  // Heads-up only (admin can book over a block or a busy time).
  const { reasons } = past ? { reasons: new Map() } : await clashesFor([{ id: row.id, startsAt: v.start, endsAt: v.end }]);
  const clash = ((reasons.get(row.id) ?? []) as string[]).map((r) => REASON[r] ?? r);

  const emailed = v.email && !past ? await sendApprovedEmail([row.id]) : false;
  return { ok: true, id: row.id, catalogueId: row.catalogueId, emailed, past, clash };
}

// Alex cancels a confirmed rehearsal (one session; a series' other sessions
// stay). The slot frees up, any change the band asked for on it goes too, and
// any card payment goes back if Alex ticked Refund (else the session waits under
// To refund). If the refund fails the session is still cancelled. Past
// sessions can be cancelled to correct the record, but never emailed.
export type AdminCancelOutcome =
  | { ok: true; emailed: boolean; past: boolean; refundError: string | null }
  | { ok: false; error: string; status: number };

export async function cancelAdminBooking(
  id: number,
  opts: { email: boolean; refund?: boolean; reason: string },
  now = new Date(),
): Promise<AdminCancelOutcome> {
  const res = await sql.begin(async (tx) => {
    const [b] = await tx<{ status: string; startsAt: Date }[]>`
      select status, starts_at as "startsAt" from rehearsal_bookings where id = ${id} for update
    `;
    if (!b) return { ok: false as const, status: 404, error: 'That booking wasn’t found.' };
    if (b.status !== 'confirmed') return { ok: false as const, status: 409, error: 'Only a confirmed booking can be cancelled.' };
    await tx`
      update rehearsal_bookings
      set status = 'cancelled', cancelled_at = ${now}, cancelled_by = 'admin', updated_at = now()
      where id = ${id}
    `;
    await tx`
      update rehearsal_bookings
      set status = 'cancelled', cancelled_at = ${now}, cancelled_by = 'admin', updated_at = now()
      where replaces_booking_id = ${id} and status = 'pending'
    `;
    return { ok: true as const, past: b.startsAt <= now };
  });
  if (!res.ok) return res;
  await closeOpenPayments([id]);
  await syncSeriesStatus([id]);
  await syncFreeForBookings([id]);
  const refund = opts.refund ? await refundSession(id) : null;
  const emailed = opts.email && !res.past ? await sendAdminCancelledEmail(id, opts.reason, refund?.ok ? refund.cents : 0) : false;
  return { ok: true, emailed, past: res.past, refundError: refund && !refund.ok ? refund.error : null };
}

// Alex edits a confirmed rehearsal: new day, times and/or note. The booking is
// changed in place, so it keeps its catalogue ID, price, payment record, gear
// and series. Admin rules as when adding: blocks and the turnover buffer don't
// stop it (reported back as a heads-up), only an overlap with another live
// booking does. A change the band asked for on it is withdrawn (it was asking
// to move the old time). A moved upcoming session can email the band the
// usual confirmation, headed "Moved"; past ones are just a record fix.
export interface AdminEditInput {
  start: Date;
  end: Date;
  note: string;
  email: boolean;
}

// { date: YYYY-MM-DD, from: HH:MM, to: HH:MM ('00:00' = midnight), note, email }
export function parseAdminEdit(body: unknown): Result<AdminEditInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const when = parseWhen(b);
  if (!when.ok) return when;
  return { ok: true, value: { ...when.value, note: parseNote(b), email: b.email === true } };
}

export type AdminEditOutcome =
  | { ok: true; moved: boolean; emailed: boolean; past: boolean; clash: string[]; withdrawn: number }
  | { ok: false; error: string; status: number };

export async function editAdminBooking(id: number, v: AdminEditInput, now = new Date()): Promise<AdminEditOutcome> {
  let res: { was: { start: Date; end: Date }; moved: boolean; withdrawn: number } | { error: string; status: number };
  const settings = await getRehearsalSettings();
  try {
    res = await sql.begin(async (tx) => {
      await lockBookings(tx);
      const [b] = await tx<
        {
          status: string; startsAt: Date; endsAt: Date; prepay: boolean; priceCents: number; paidCents: number;
          paymentStatus: string; specialRateCents: number | null;
        }[]
      >`
        select b.status, b.starts_at as "startsAt", b.ends_at as "endsAt", b.prepay, b.price_cents as "priceCents",
               b.paid_cents as "paidCents", b.payment_status as "paymentStatus", r.special_rate_cents as "specialRateCents"
        from rehearsal_bookings b join rehearsal_bands r on r.id = b.band_id
        where b.id = ${id} for update of b
      `;
      if (!b) return { status: 404, error: 'That booking wasn’t found.' };
      if (b.status !== 'confirmed') return { status: 409, error: 'Only a confirmed booking can be edited.' };
      const moved = b.startsAt.getTime() !== v.start.getTime() || b.endsAt.getTime() !== v.end.getTime();
      // A moved session gets a fresh day-before reminder for its new time.
      await tx`
        update rehearsal_bookings
        set starts_at = ${v.start}, ends_at = ${v.end}, note = ${v.note},
            reminder_sent_at = case when ${moved} then null else reminder_sent_at end,
            updated_at = now()
        where id = ${id}
      `;
      let withdrawn = 0;
      if (moved && b.prepay) {
        // A new length is priced again, so there may be some left to pay; a new
        // time is due again.
        const minutes = (s: Date, e: Date) => Math.round((e.getTime() - s.getTime()) / 60_000);
        const price =
          minutes(v.start, v.end) === minutes(b.startsAt, b.endsAt)
            ? b.priceCents
            : prepayPrice(minutes(v.start, v.end), b.specialRateCents, settings);
        const status = ['paid', 'unpaid'].includes(b.paymentStatus) ? settledStatus(price, b.paidCents) : b.paymentStatus;
        await tx`
          update rehearsal_bookings
          set price_cents = ${price}, payment_status = ${status}, due_at = ${dueAt(v.start, now)},
              pay_reminder_sent_at = null, overdue_notified_at = null
          where id = ${id}
        `;
      }
      if (moved) {
        const rows = await tx`
          update rehearsal_bookings
          set status = 'cancelled', cancelled_at = ${now}, cancelled_by = 'admin', updated_at = now()
          where replaces_booking_id = ${id} and status = 'pending'
          returning id
        `;
        withdrawn = rows.length;
      }
      return { was: { start: b.startsAt, end: b.endsAt }, moved, withdrawn };
    });
  } catch (e) {
    // exclusion_violation: the new time overlaps another pending/confirmed booking.
    if ((e as { code?: string }).code === '23P01') {
      return { ok: false, status: 409, error: 'That overlaps another booking. Pick a different time.' };
    }
    throw e;
  }
  if ('error' in res) return { ok: false, ...res };
  if (res.moved) await closeOpenPayments([id]);
  await syncFreeForBookings([id]); // a new length or date can change what's free

  const past = v.start <= now;
  const { reasons } = res.moved && !past ? await clashesFor([{ id, startsAt: v.start, endsAt: v.end }]) : { reasons: new Map() };
  const clash = ((reasons.get(id) ?? []) as string[]).map((r) => REASON[r] ?? r);
  const emailed = v.email && res.moved && !past ? await sendApprovedEmail([id], { was: res.was }) : false;
  return { ok: true, moved: res.moved, emailed, past, clash, withdrawn: res.withdrawn };
}
