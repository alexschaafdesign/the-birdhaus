import { sql } from '../db';
import { chicagoDate, type BookingStatus } from './availability.ts';
import { describeRule, type Freq } from './series.ts';
import type { BookingKind } from './request-rules.ts';
import { syncFreeForBookings } from './free-sessions-data';
import { closeOpenPayments } from './payment-links';
import { dueAt, settledStatus } from './prepay.ts';

// Admin-side reads and writes on rehearsal bookings: approve, decline, payment
// status, and the lists the Requests and Bands screens show. Emails are sent
// by the callers (lib/rehearsal/emails.ts) after a write commits.

// 'free' is earned (3 paid sessions, lib/rehearsal/free-sessions.ts) and only set
// by the sync there, never by hand.
export type PaymentStatus = 'unpaid' | 'paid' | 'comped' | 'refunded' | 'free';
export type PaymentMethod = 'venmo' | 'square' | 'cash';

export interface AdminBooking {
  id: number;
  kind: BookingKind;
  catalogueId: string;
  bandId: number;
  bandName: string;
  bandEmail: string;
  rateNotes: string; // private
  startsAt: Date;
  endsAt: Date;
  status: BookingStatus;
  expiresAt: Date;
  priceCents: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentProvider: PaymentMethod | null;
  paidAt: Date | null;
  // Paying through Square first (prepay.ts); false = the old way, by hand.
  prepay: boolean;
  bandComped: boolean;
  paidCents: number;
  cardCents: number; // of that, paid through Square and not refunded: what Refund sends back
  dueAt: Date | null;
  payWaivedAt: Date | null;
  refundWaivedAt: Date | null;
  // They say they've sent it on Venmo and Alex hasn't answered (venmo-claims.ts).
  venmoKey: string | null;
  venmoCents: number | null;
  venmoSaidAt: Date | null;
  note: string;
  gearNeeded: string[];
  gearNotes: string;
  declineReason: string;
  requestKey: string | null;
  calendarUnchecked: boolean;
  conflict: boolean;
  cancelledBy: 'band' | 'admin' | null;
  adminEmailedAt: Date | null;
  bandEmailedAt: Date | null;
  createdAt: Date;
  seriesId: number | null;
  seriesFreq: Freq | null;
  seriesStart: Date | null; // first occurrence, for the "3rd Tuesday" label
  seriesOngoing: boolean;
  // A change request: the booking it would replace (all null otherwise).
  replacesId: number | null;
  replacesCatalogueId: string | null;
  replacesStartsAt: Date | null;
  replacesEndsAt: Date | null;
  replacesStatus: BookingStatus | null;
}

// "Weekly on Wednesdays" for a series booking, else null.
export function repeatLabel(b: Pick<AdminBooking, 'seriesFreq' | 'seriesStart' | 'seriesOngoing'>): string | null {
  if (!b.seriesFreq || !b.seriesStart) return null;
  return `${describeRule(chicagoDate(b.seriesStart), b.seriesFreq)}${b.seriesOngoing ? ', until ended' : ''}`;
}

// A fresh fragment per call (postgres.js composition).
function select() {
  return sql`
    select b.id::int as id, b.kind, b.catalogue_id as "catalogueId", b.band_id::int as "bandId",
           r.name as "bandName", r.email as "bandEmail", r.rate_notes as "rateNotes",
           b.starts_at as "startsAt", b.ends_at as "endsAt", b.status, b.expires_at as "expiresAt",
           b.price_cents as "priceCents", b.payment_method as "paymentMethod",
           b.payment_status as "paymentStatus", b.payment_provider as "paymentProvider", b.paid_at as "paidAt",
           b.prepay, r.comped as "bandComped", b.paid_cents as "paidCents",
           least(b.paid_cents, (
             select coalesce(sum(pi.amount_cents - pi.refunded_cents), 0) from rehearsal_payment_items pi
             join rehearsal_payments p on p.id = pi.payment_id
             where pi.booking_id = b.id and p.square_payment_id is not null
           ))::int as "cardCents", b.due_at as "dueAt", b.pay_waived_at as "payWaivedAt",
           b.refund_waived_at as "refundWaivedAt", b.venmo_key as "venmoKey", b.venmo_cents as "venmoCents",
           b.venmo_said_at as "venmoSaidAt", b.note, b.gear_needed as "gearNeeded", b.gear_notes as "gearNotes",
           b.decline_reason as "declineReason", b.request_key as "requestKey",
           b.calendar_unchecked as "calendarUnchecked", b.conflict, b.cancelled_by as "cancelledBy",
           b.admin_emailed_at as "adminEmailedAt", b.band_emailed_at as "bandEmailedAt",
           b.created_at as "createdAt",
           b.series_id::int as "seriesId", s.freq as "seriesFreq",
           (select min(f.starts_at) from rehearsal_bookings f where f.series_id = b.series_id) as "seriesStart",
           (s.id is not null and s.until_date is null and s.occurrences is null) as "seriesOngoing",
           o.id::int as "replacesId", o.catalogue_id as "replacesCatalogueId",
           o.starts_at as "replacesStartsAt", o.ends_at as "replacesEndsAt", o.status as "replacesStatus"
    from rehearsal_bookings b
    join rehearsal_bands r on r.id = b.band_id
    left join rehearsal_series s on s.id = b.series_id
    left join rehearsal_bookings o on o.id = b.replaces_booking_id
  `;
}

// Pending is only "live" until it expires or its session starts; after that
// it's shown (and treated) as expired, whatever the stored status says.
export function isLivePending(b: Pick<AdminBooking, 'status' | 'expiresAt' | 'startsAt'>, now = new Date()): boolean {
  return b.status === 'pending' && b.expiresAt > now && b.startsAt > now;
}

export function displayStatus(b: Pick<AdminBooking, 'status' | 'expiresAt' | 'startsAt'>, now = new Date()): BookingStatus {
  return b.status === 'pending' && !isLivePending(b, now) ? 'expired' : b.status;
}

export async function bookingsByRequest(requestKey: string): Promise<AdminBooking[]> {
  return sql<AdminBooking[]>`${select()} where b.request_key = ${requestKey} order by b.starts_at`;
}

export async function bookingsByIds(ids: number[]): Promise<AdminBooking[]> {
  if (ids.length === 0) return [];
  return sql<AdminBooking[]>`${select()} where b.id in ${sql(ids)} order by b.starts_at`;
}

export async function pendingBookings(): Promise<AdminBooking[]> {
  return sql<AdminBooking[]>`${select()} where b.status = 'pending' order by b.created_at, b.starts_at`;
}

export async function upcomingConfirmed(): Promise<AdminBooking[]> {
  return sql<AdminBooking[]>`
    ${select()} where b.status = 'confirmed' and b.ends_at > now() order by b.starts_at
  `;
}

// Sessions that have started and aren't paid or comped. Never tours (free).
export async function outstandingBookings(): Promise<AdminBooking[]> {
  return sql<AdminBooking[]>`
    ${select()} where b.kind = 'rehearsal' and b.status = 'confirmed' and b.payment_status = 'unpaid' and b.starts_at <= now()
    order by b.starts_at
  `;
}

export async function bandHistory(bandId: number): Promise<AdminBooking[]> {
  return sql<AdminBooking[]>`${select()} where b.band_id = ${bandId} order by b.starts_at desc`;
}

// Group a list into requests (blocks sent together), oldest request first.
export function groupByRequest(list: AdminBooking[]): AdminBooking[][] {
  const map = new Map<string, AdminBooking[]>();
  for (const b of list) {
    const k = b.requestKey ?? `booking-${b.id}`;
    map.set(k, [...(map.get(k) ?? []), b]);
  }
  return [...map.values()];
}

// --- writes ------------------------------------------------------------------

// Confirms live pending bookings. Returns what was approved; anything else
// (already decided, expired, already started) is left alone.
//
// An approved change replaces its original in the same transaction: the
// original is cancelled and its payment record (paid, comped, …) moves to
// the new booking, so a paid session isn't counted twice in the band's
// totals. The new booking already carries the original's price.
export async function approveBookings(ids: number[], now = new Date()): Promise<number[]> {
  if (ids.length === 0) return [];
  const { approved, swapped } = await sql.begin(async (tx) => {
    const rows = await tx<{ id: number; replacesBookingId: number | null; prepay: boolean; startsAt: Date; priceCents: number }[]>`
      update rehearsal_bookings
      set status = 'confirmed', decided_at = ${now}, updated_at = now()
      where id in ${sql(ids)} and status = 'pending' and expires_at > ${now} and starts_at > ${now}
      returning id::int as id, replaces_booking_id::int as "replacesBookingId", prepay, starts_at as "startsAt",
                price_cents as "priceCents"
    `;
    const swapped: number[] = [];
    for (const r of rows) {
      // From here on it's due (nothing happens for sessions paid the old way).
      if (r.prepay) await tx`update rehearsal_bookings set due_at = ${dueAt(r.startsAt, now)} where id = ${r.id}`;
      if (!r.replacesBookingId) continue;
      const [o] = await tx<
        { status: BookingStatus; paymentStatus: PaymentStatus; paymentProvider: PaymentMethod | null; paymentRef: string | null; paidAt: Date | null; paidCents: number; payWaivedAt: Date | null; venmoKey: string | null; venmoCents: number | null; venmoSaidAt: Date | null }[]
      >`
        select status, payment_status as "paymentStatus", payment_provider as "paymentProvider",
               payment_ref as "paymentRef", paid_at as "paidAt", paid_cents as "paidCents",
               pay_waived_at as "payWaivedAt", venmo_key as "venmoKey", venmo_cents as "venmoCents", venmo_said_at as "venmoSaidAt"
        from rehearsal_bookings where id = ${r.replacesBookingId}
        for update
      `;
      if (!o || o.status !== 'confirmed') continue; // already gone: the change just stands on its own
      await tx`
        update rehearsal_bookings
        set payment_status = ${
          // Paid for an hour and moved to three: there's some left to pay.
          r.prepay && o.paymentStatus === 'paid' ? settledStatus(r.priceCents, o.paidCents) : o.paymentStatus
        },
            paid_cents = ${o.paidCents}, pay_waived_at = ${o.payWaivedAt}, payment_provider = ${o.paymentProvider},
            payment_ref = ${o.paymentRef}, paid_at = ${o.paidAt},
            venmo_key = ${o.venmoKey}, venmo_cents = ${o.venmoCents}, venmo_said_at = ${o.venmoSaidAt}, updated_at = now()
        where id = ${r.id}
      `;
      await tx`
        update rehearsal_bookings
        set status = 'cancelled', cancelled_at = ${now}, cancelled_by = 'band',
            payment_status = 'unpaid', payment_provider = null, payment_ref = null, paid_at = null,
            paid_cents = 0, venmo_key = null, venmo_cents = null, venmo_said_at = null, venmo_nudged_at = null,
            updated_at = now()
        where id = ${r.replacesBookingId}
      `;
      // The payment follows the session, so a later refund finds it.
      await tx`update rehearsal_payment_items set booking_id = ${r.id} where booking_id = ${r.replacesBookingId}`;
      swapped.push(r.replacesBookingId);
    }
    return { approved: rows.map((r) => r.id), swapped };
  });
  await closeOpenPayments(approved); // a moved session's open checkout (moved along with it)
  await syncSeriesStatus(swapped);
  await syncFreeForBookings(approved);
  return approved;
}

// Declines pending bookings (expired-but-unmarked ones too, so Alex can tidy).
export async function declineBookings(ids: number[], reason: string, now = new Date()): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await sql<{ id: number }[]>`
    update rehearsal_bookings
    set status = 'declined', decline_reason = ${reason.trim().slice(0, 2000)}, decided_at = ${now}, updated_at = now()
    where id in ${sql(ids)} and status = 'pending'
    returning id::int as id
  `;
  return rows.map((r) => r.id);
}

// One-click payment status. Paid records how (the method the band chose,
// unless told otherwise) and when; unpaid/comped clear both. Tours take none.
// Then the band's free sessions are brought up to date.
export async function setPaymentStatus(
  id: number,
  status: Exclude<PaymentStatus, 'free'>,
  provider?: PaymentMethod,
  now = new Date(),
): Promise<boolean> {
  // Square money on it: only a refund in Square takes it back off, so the site
  // and Square can't disagree.
  if (status === 'unpaid' || status === 'comped') {
    const [paid] = await sql`
      select 1 from rehearsal_payment_items i join rehearsal_payments p on p.id = i.payment_id
      where i.booking_id = ${id} and p.square_payment_id is not null and i.refunded_cents < i.amount_cents limit 1
    `;
    if (paid) return false;
  }
  // Paid by hand on a prepay session counts as its full price.
  const rows =
    status === 'paid'
      ? await sql`
          update rehearsal_bookings
          set payment_status = 'paid', paid_at = ${now}, paid_cents = case when prepay then greatest(price_cents, paid_cents) else 0 end,
              payment_provider = coalesce(${provider ?? null}, payment_method), updated_at = now()
          where id = ${id} and status = 'confirmed' and kind = 'rehearsal'
          returning id
        `
      : status === 'refunded'
        ? await sql`
            update rehearsal_bookings set payment_status = 'refunded', paid_cents = 0, updated_at = now()
            where id = ${id} and payment_status = 'paid' and kind = 'rehearsal'
            returning id
          `
        : await sql`
            update rehearsal_bookings
            set payment_status = ${status}, paid_at = null, payment_provider = null, paid_cents = 0, updated_at = now()
            where id = ${id} and status = 'confirmed' and kind = 'rehearsal'
            returning id
          `;
  if (rows.length > 0) {
    // Alex has settled it himself, so there's no Venmo left to check.
    await sql`
      update rehearsal_bookings set venmo_key = null, venmo_cents = null, venmo_said_at = null, venmo_nudged_at = null
      where id = ${id} and venmo_key is not null
    `;
    await closeOpenPayments([id]);
    await syncFreeForBookings([id]);
  }
  return rows.length > 0;
}

// Alex changes what one session costs (a sliding-scale deal), before or after
// it's paid. Confirmed or requested prepay sessions only.
export async function setBookingPrice(id: number, cents: number): Promise<boolean> {
  const rows = await sql`
    update rehearsal_bookings
    set price_cents = ${cents},
        payment_status = case
          when payment_status not in ('paid', 'unpaid') then payment_status
          when paid_cents > 0 and paid_cents >= ${cents} then 'paid' else 'unpaid' end,
        updated_at = now()
    where id = ${id} and prepay and kind = 'rehearsal' and status in ('pending', 'confirmed')
    returning id
  `;
  if (rows.length === 0) return false;
  await closeOpenPayments([id]);
  await syncFreeForBookings([id]);
  return true;
}

// "Let it stand": no more chasing, and the band gets the address and code.
export async function waiveDue(id: number): Promise<boolean> {
  const rows = await sql`
    update rehearsal_bookings set pay_waived_at = now(), updated_at = now()
    where id = ${id} and prepay and status = 'confirmed' and payment_status = 'unpaid'
    returning id
  `;
  return rows.length > 0;
}

// Cancelled sessions still holding the band's money (any way they paid).
export async function refundsToGive(): Promise<AdminBooking[]> {
  return sql<AdminBooking[]>`
    ${select()} where b.status = 'cancelled' and b.prepay and b.paid_cents > 0 and b.refund_waived_at is null
    order by b.cancelled_at
  `;
}

// Alex gave a hand-paid band its money back. Not for money Square holds: that
// goes back with Refund (payments.ts) or in the Square dashboard.
export async function markRefundGiven(id: number): Promise<boolean> {
  const rows = await sql`
    update rehearsal_bookings set payment_status = 'refunded', paid_cents = 0, updated_at = now()
    where id = ${id} and status = 'cancelled' and paid_cents > 0
      and not exists (
        select 1 from rehearsal_payment_items i join rehearsal_payments p on p.id = i.payment_id
        where i.booking_id = ${id} and p.square_payment_id is not null and i.refunded_cents < i.amount_cents
      )
    returning id
  `;
  return rows.length > 0;
}

// Alex is keeping the money for a cancelled session (late cancel, no-show).
export async function waiveRefund(id: number): Promise<boolean> {
  const rows = await sql`
    update rehearsal_bookings set refund_waived_at = now(), updated_at = now()
    where id = ${id} and status = 'cancelled' and paid_cents > 0
    returning id
  `;
  return rows.length > 0;
}

export async function markEmailed(ids: number[], who: 'admin' | 'band', at = new Date()): Promise<void> {
  if (ids.length === 0) return;
  if (who === 'admin') await sql`update rehearsal_bookings set admin_emailed_at = ${at} where id in ${sql(ids)}`;
  else await sql`update rehearsal_bookings set band_emailed_at = ${at} where id in ${sql(ids)}`;
}

// --- band totals (rehearsals only: tours aren't sessions) ----------------------

export interface BandTotals {
  sessions: number; // confirmed sessions that have started
  upcoming: number;
  paidCents: number;
  outstandingCents: number;
  paidSessions: number; // marked paid (or comped)
  waitingSessions: number; // played, confirmed, not marked paid yet
}

export async function bandTotals(bandId: number): Promise<BandTotals> {
  const [t] = await sql<BandTotals[]>`
    select
      count(*) filter (where status = 'confirmed' and starts_at <= now())::int as sessions,
      count(*) filter (where status = 'confirmed' and starts_at > now())::int as upcoming,
      coalesce(sum(price_cents) filter (where payment_status = 'paid'), 0)::int as "paidCents",
      coalesce(sum(price_cents) filter (where status = 'confirmed' and payment_status = 'unpaid' and starts_at <= now()), 0)::int
        as "outstandingCents",
      count(*) filter (where status = 'confirmed' and payment_status in ('paid', 'comped'))::int as "paidSessions",
      count(*) filter (where status = 'confirmed' and payment_status = 'unpaid' and starts_at <= now())::int
        as "waitingSessions"
    from rehearsal_bookings
    where band_id = ${bandId} and kind = 'rehearsal'
  `;
  return t;
}

// A series is confirmed once any of its sessions is, declined once none are
// pending or confirmed. Called after approve/decline.
export async function syncSeriesStatus(bookingIds: number[]): Promise<void> {
  if (bookingIds.length === 0) return;
  await sql`
    update rehearsal_series s set
      status = case
        when exists (select 1 from rehearsal_bookings b where b.series_id = s.id and b.status = 'confirmed') then 'confirmed'
        when exists (select 1 from rehearsal_bookings b where b.series_id = s.id and b.status = 'pending') then 'pending'
        else 'declined'
      end,
      updated_at = now()
    where s.id in (select series_id from rehearsal_bookings where id in ${sql(bookingIds)} and series_id is not null)
  `;
}

// Admin edits one session's gear (a series' gear was copied onto each). Tours have none.
export async function setBookingGear(id: number, gearNeeded: string[], gearNotes: string): Promise<boolean> {
  const rows = await sql`
    update rehearsal_bookings set gear_needed = ${gearNeeded}::text[], gear_notes = ${gearNotes}, updated_at = now()
    where id = ${id} and kind = 'rehearsal'
    returning id
  `;
  return rows.length > 0;
}

// Pending and confirmed bookings in a span (admin Calendar).
export async function bookingsBetween(from: Date, to: Date): Promise<AdminBooking[]> {
  return sql<AdminBooking[]>`
    ${select()} where b.status in ('pending', 'confirmed') and b.ends_at > ${from} and b.starts_at < ${to}
    order by b.starts_at
  `;
}
