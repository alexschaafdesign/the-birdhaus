import { randomBytes } from 'node:crypto';
import { sql } from '../db';
import { bookingsByIds, type AdminBooking } from './decisions';
import { sendVenmoMissingEmail, sendVenmoSentEmail } from './emails';
import { money } from './format.ts';
import { bandFree, syncFree } from './free-sessions-data';
import { closeOpenPayments } from './payment-links';
import { checkOpenPayments, confirmSettled, waitingToPay } from './payments';
import { owedCents, settledStatus } from './prepay.ts';

// Paying by Venmo. Venmo can't tell the site about a payment, so the band says
// "I've sent it" and Alex answers "Got it" or "Not there" (email links, or
// Check Venmo on Requests). Nothing is paid, and no address or door code goes
// out, until Got it. Meanwhile they aren't chased for it.
//
// One Venmo payment can cover several sessions: they share a venmo_key.

export type ClaimOutcome = { ok: true } | { ok: false; error: string; status: number };

class ChangedError extends Error {}
const CHANGED = { ok: false as const, status: 409, error: 'Something changed. Reload the page and check before you send anything.' };

export async function claimVenmo(bandId: number, bookingIds: number[], totalCents: number, now = new Date()): Promise<ClaimOutcome> {
  const ids = [...new Set(bookingIds)];
  if (ids.length === 0) return { ok: false, status: 400, error: 'Pick a session to pay for.' };
  // Already paid by card a moment ago?
  if (await checkOpenPayments(ids)) return { ok: false, status: 409, error: 'A card payment already went through. Reload the page to see it.' };

  const list = (await bookingsByIds(ids)).filter((b) => b.bandId === bandId);
  if (list.some((b) => b.venmoKey)) return { ok: false, status: 409, error: 'You’ve already told Alex about that one. Reload the page to see it.' };
  const { willBeFree } = await bandFree(bandId);
  const due = list.map((b) => ({ id: b.id, cents: owedCents(b) }));
  if (
    list.length !== ids.length ||
    due.some((d) => d.cents === 0 || willBeFree.includes(d.id)) ||
    due.reduce((t, d) => t + d.cents, 0) !== totalCents
  ) {
    return CHANGED;
  }
  const key = randomBytes(12).toString('base64url');
  try {
    await sql.begin(async (tx) => {
      for (const d of due) {
        const rows = await tx`
          update rehearsal_bookings
          set venmo_key = ${key}, venmo_cents = ${d.cents}, venmo_said_at = ${now}, venmo_nudged_at = null, updated_at = now()
          where id = ${d.id} and venmo_key is null and status = 'confirmed' and payment_status = 'unpaid'
          returning id
        `;
        if (rows.length === 0) throw new ChangedError();
      }
    });
  } catch (e) {
    if (e instanceof ChangedError) return CHANGED;
    throw e;
  }
  // So they don't pay by card as well.
  await closeOpenPayments(ids);
  await sendVenmoSentEmail(await claimedBookings(key));
  return { ok: true };
}

// "I haven't sent it": back to paying any way they like.
export async function undoClaim(bandId: number, key: string): Promise<boolean> {
  const rows = await sql`
    update rehearsal_bookings
    set venmo_key = null, venmo_cents = null, venmo_said_at = null, venmo_nudged_at = null, updated_at = now()
    where venmo_key = ${key} and band_id = ${bandId}
    returning id
  `;
  return rows.length > 0;
}

export async function claimedBookings(key: string): Promise<AdminBooking[]> {
  const rows = await sql<{ id: number }[]>`select id::int as id from rehearsal_bookings where venmo_key = ${key}`;
  return bookingsByIds(rows.map((r) => r.id));
}

// Every payment Alex hasn't answered yet, oldest first. Cancelled sessions too:
// the money may still have come in, and then it's owed back.
export async function openClaims(): Promise<AdminBooking[][]> {
  const rows = await sql<{ id: number }[]>`select id::int as id from rehearsal_bookings where venmo_key is not null`;
  const groups = new Map<string, AdminBooking[]>();
  for (const b of await bookingsByIds(rows.map((r) => r.id))) groups.set(b.venmoKey!, [...(groups.get(b.venmoKey!) ?? []), b]);
  return [...groups.values()].sort((a, b) => a[0].venmoSaidAt!.getTime() - b[0].venmoSaidAt!.getTime());
}

// Alex answered. Returns what to tell him; null = nothing waiting under that
// key any more (answered already, or the band took it back).
export async function answerClaim(key: string, answer: 'gotit' | 'notthere', now = new Date()): Promise<string | null> {
  const [first] = await claimedBookings(key);
  if (!first) return null;
  const waiting = await waitingToPay(first.bandId, now);
  const done = await sql.begin(async (tx) => {
    const rows = await tx<
      { id: number; cents: number; catalogueId: string; status: string; paymentStatus: string; priceCents: number; paidCents: number }[]
    >`
      select id::int as id, venmo_cents as cents, catalogue_id as "catalogueId", status,
             payment_status as "paymentStatus", price_cents as "priceCents", paid_cents as "paidCents"
      from rehearsal_bookings where venmo_key = ${key}
      order by id
      for update
    `;
    if (rows.length === 0) return null;
    const ids = rows.map((r) => r.id);
    const paid: number[] = [];
    const back: string[] = []; // cancelled: now under To refund
    const extra: string[] = []; // didn't need paying: send it back
    if (answer === 'gotit') {
      for (const r of rows) {
        const cancelled = r.status === 'cancelled';
        if (!cancelled && (r.status !== 'confirmed' || r.paymentStatus !== 'unpaid')) {
          extra.push(`${r.catalogueId} was already ${r.paymentStatus}, so send the ${money(r.cents)} back in Venmo.`);
          continue;
        }
        const paidCents = r.paidCents + r.cents;
        await tx`
          update rehearsal_bookings
          set paid_cents = ${paidCents}, payment_status = ${cancelled ? 'paid' : settledStatus(r.priceCents, paidCents)},
              payment_provider = 'venmo', paid_at = ${now}
          where id = ${r.id}
        `;
        if (cancelled) back.push(r.catalogueId);
        else paid.push(r.id);
      }
    }
    await tx`
      update rehearsal_bookings
      set venmo_key = null, venmo_cents = null, venmo_said_at = null, venmo_nudged_at = null, updated_at = now()
      where id in ${tx(ids)}
    `;
    // Not there: if it's past due, Alex gets asked about it again. The email
    // below is their reminder.
    if (answer === 'notthere') {
      await tx`update rehearsal_bookings set overdue_notified_at = null, pay_reminder_sent_at = ${now} where id in ${tx(ids)}`;
    }
    return { ids, paid, back, extra };
  });
  if (!done) return null;

  if (answer === 'notthere') {
    const told = await sendVenmoMissingEmail(done.ids);
    return told ? 'Back to not paid. The band has been told you couldn’t find it.' : 'Back to not paid. No email went to the band.';
  }
  await closeOpenPayments(done.ids);
  await syncFree([first.bandId]);
  await confirmSettled(waiting, { paid: true });
  return [
    done.paid.length ? `Marked paid${done.paid.length > 1 ? ` (${done.paid.length} sessions)` : ''}. The band gets the address for anything that’s settled.` : '',
    done.back.length ? `${done.back.join(', ')} was cancelled, so it’s under To refund.` : '',
    ...done.extra,
  ]
    .filter(Boolean)
    .join(' ');
}
