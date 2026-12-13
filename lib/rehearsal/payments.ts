import { randomBytes } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { sql } from '../db';
import { sendAdminAlertEmail } from '../alerts';
import { SITE_URL } from '../site';
import { createCustomPaymentLink, findOrderPayment, isSquareSyncEnabled, refundPayment } from '../square';
import { bookingsByIds } from './decisions';
import { sendApprovedEmail, sendPaidEmail } from './emails';
import { money, sessionLabel } from './format.ts';
import { bandFree, syncFree } from './free-sessions-data';
import { closeOpenPayments } from './payment-links';
import { afterRefund, allocateRefund, isCleared, owedCents, settledStatus } from './prepay.ts';

// Rehearsal payments through Square: start a checkout, record the payment when
// Square says it went through, record refunds. Rules: prepay.ts.
//
// A payment is recorded once, whichever tells us first: Square's webhook, the
// band coming back from checkout, or the daily job. Anything that doesn't add
// up (paid twice, paid after it was cancelled, wrong amount) is kept on the
// payment and emailed to Alex; nothing is refunded unless Alex says so.

export const MAX_SESSIONS_PER_PAYMENT = 12;

export type CheckoutOutcome = { ok: true; url: string } | { ok: false; error: string; status: number };

interface OpenPayment {
  id: number;
  orderId: string;
  url: string;
  createdAt: Date;
  items: string; // "bookingId:cents,…" in booking order
}

export async function startCheckout(bandId: number, bookingIds: number[], now = new Date()): Promise<CheckoutOutcome> {
  const ids = [...new Set(bookingIds)].sort((a, b) => a - b);
  if (ids.length === 0) return { ok: false, status: 400, error: 'Pick a session to pay for.' };
  if (ids.length > MAX_SESSIONS_PER_PAYMENT) {
    return { ok: false, status: 400, error: `Up to ${MAX_SESSIONS_PER_PAYMENT} sessions at a time.` };
  }
  if (!isSquareSyncEnabled()) return { ok: false, status: 503, error: 'Paying online isn’t available here right now.' };

  // A checkout they already opened for any of these: if it's been paid, record
  // it instead of charging again; if it's for the same thing, reuse it.
  const open = await sql<OpenPayment[]>`
    select p.id::int as id, p.square_order_id as "orderId", p.url, p.created_at as "createdAt",
           (select string_agg(i.booking_id || ':' || i.amount_cents, ',' order by i.booking_id)
            from rehearsal_payment_items i where i.payment_id = p.id) as items
    from rehearsal_payments p
    where p.band_id = ${bandId} and p.status = 'open'
      and exists (select 1 from rehearsal_payment_items i where i.payment_id = p.id and i.booking_id in ${sql(ids)})
  `;
  for (const p of open) {
    if (await checkWithSquare(p.orderId)) {
      return { ok: false, status: 409, error: 'That payment already went through. Reload the page to see it.' };
    }
  }

  const list = (await bookingsByIds(ids)).filter((b) => b.bandId === bandId);
  const due = list.map((b) => ({ b, cents: owedCents(b) }));
  if (list.length !== ids.length || due.some((d) => d.cents === 0)) {
    return { ok: false, status: 409, error: 'One of those doesn’t need paying any more. Reload the page and check.' };
  }
  if (list.some((b) => b.venmoKey)) {
    return { ok: false, status: 409, error: 'You’ve said you sent Venmo for one of those. Reload the page to see it.' };
  }
  const { willBeFree } = await bandFree(bandId);
  if (ids.some((id) => willBeFree.includes(id))) {
    return { ok: false, status: 409, error: 'One of those is going to be free. Reload the page and check.' };
  }

  const key = [...due].sort((x, y) => x.b.id - y.b.id).map((d) => `${d.b.id}:${d.cents}`).join(',');
  const same = open.find((p) => p.items === key && now.getTime() - p.createdAt.getTime() < 24 * 3_600_000);
  if (same) return { ok: true, url: same.url };
  await closeOpenPayments(ids);

  const returnKey = randomBytes(24).toString('base64url');
  const total = due.reduce((t, d) => t + d.cents, 0);
  const link = await createCustomPaymentLink({
    lines: due.map((d) => ({ name: `Rehearsal: ${sessionLabel(d.b.startsAt, d.b.endsAt)}`, amountCents: d.cents })),
    redirectUrl: `${SITE_URL}/rehearsal/paid/${returnKey}`,
    buyerEmail: list[0].bandEmail,
    note: `Rehearsal ${list.map((b) => b.catalogueId).join(', ')}`,
  });
  if (!link) return { ok: false, status: 503, error: 'Paying online isn’t available here right now.' };
  await sql.begin(async (tx) => {
    const [p] = await tx<{ id: number }[]>`
      insert into rehearsal_payments (band_id, amount_cents, return_key, square_link_id, square_order_id, url)
      values (${bandId}, ${total}, ${returnKey}, ${link.paymentLinkId}, ${link.orderId}, ${link.url})
      returning id::int as id
    `;
    for (const d of due) {
      await tx`
        insert into rehearsal_payment_items (payment_id, booking_id, amount_cents) values (${p.id}, ${d.b.id}, ${d.cents})
      `;
    }
  });
  return { ok: true, url: link.url };
}

// --- sending the address once a session is settled -------------------------------

// Upcoming sessions the band hasn't had the address for, because there's still
// something to pay. Take this before a change that might settle some…
export async function waitingToPay(bandId: number, now = new Date()): Promise<number[]> {
  const rows = await sql<{ id: number }[]>`
    select id::int as id from rehearsal_bookings
    where band_id = ${bandId} and prepay and kind = 'rehearsal' and status = 'confirmed'
      and payment_status = 'unpaid' and ends_at > ${now}
  `;
  return (await bookingsByIds(rows.map((r) => r.id))).filter((b) => !isCleared(b)).map((b) => b.id);
}

// …then this after it: the confirmation (address, calendar file) for the ones
// that are settled now. That includes a session that just became free.
export async function confirmSettled(waiting: number[], opts: { paid?: boolean } = {}): Promise<void> {
  const ids = (await bookingsByIds(waiting)).filter((b) => b.status === 'confirmed' && isCleared(b)).map((b) => b.id);
  if (ids.length === 0) return;
  if (opts.paid) await sendPaidEmail(ids);
  else await sendApprovedEmail(ids);
}

// --- recording a payment -------------------------------------------------------

export interface SquarePaid {
  orderId: string;
  paymentId: string;
  amountCents: number;
}

// Records a completed Square payment. False = the order isn't a rehearsal's.
// Throws on a database failure, so the webhook can answer 500 and Square retries.
export async function recordPayment(v: SquarePaid, now = new Date()): Promise<boolean> {
  const [known] = await sql<{ bandId: number }[]>`
    select band_id::int as "bandId" from rehearsal_payments where square_order_id = ${v.orderId}
  `;
  if (!known) return false;
  const waiting = await waitingToPay(known.bandId, now);
  const res = await sql.begin(async (tx) => {
    const [p] = await tx<{ id: number; bandId: number; amountCents: number; paymentId: string | null }[]>`
      select id::int as id, band_id::int as "bandId", amount_cents as "amountCents", square_payment_id as "paymentId"
      from rehearsal_payments where square_order_id = ${v.orderId} for update
    `;
    if (!p) return null;
    const none = { bandId: p.bandId, touched: [] as number[], problems: [] as string[] };
    if (p.paymentId === v.paymentId) return none; // already recorded
    if (p.paymentId) return { ...none, problems: [`A second payment of ${money(v.amountCents)} came in on the same checkout.`] };

    const problems: string[] = [];
    const items = await tx<
      { id: number; cents: number; catalogueId: string; status: string; paymentStatus: string; prepay: boolean; priceCents: number; paidCents: number }[]
    >`
      select b.id::int as id, i.amount_cents as cents, b.catalogue_id as "catalogueId", b.status,
             b.payment_status as "paymentStatus", b.prepay, b.price_cents as "priceCents", b.paid_cents as "paidCents"
      from rehearsal_payment_items i join rehearsal_bookings b on b.id = i.booking_id
      where i.payment_id = ${p.id}
      order by b.id
      for update of b
    `;
    if (v.amountCents !== p.amountCents) {
      problems.push(
        `It was for ${money(p.amountCents)} but ${money(v.amountCents)} was paid, so nothing was marked paid (${items.map((i) => i.catalogueId).join(', ')}).`,
      );
    } else {
      for (const i of items) {
        const paidCents = i.paidCents + i.cents;
        // Wanted: a confirmed session that's still unpaid.
        const wanted = i.status === 'confirmed' && i.paymentStatus === 'unpaid';
        if (i.status !== 'confirmed') problems.push(`${i.catalogueId} (${money(i.cents)}) was already ${i.status} when they paid.`);
        else if (!wanted) problems.push(`${i.catalogueId} (${money(i.cents)}) was already ${i.paymentStatus} when they paid.`);
        // A cancelled one is marked paid too: that's what puts it under To refund.
        const status = wanted ? settledStatus(i.priceCents, paidCents) : i.status !== 'confirmed' ? 'paid' : i.paymentStatus;
        await tx`
          update rehearsal_bookings
          set paid_cents = ${paidCents}, payment_status = ${status},
              payment_provider = case when ${status} in ('paid', 'unpaid') then 'square' else payment_provider end,
              payment_ref = ${v.paymentId}, paid_at = case when ${status} = 'paid' then ${now}::timestamptz else paid_at end,
              updated_at = now()
          where id = ${i.id}
        `;
      }
    }
    await tx`
      update rehearsal_payments
      set status = 'paid', square_payment_id = ${v.paymentId}, paid_at = ${now}, problem = ${problems.join(' ').slice(0, 1000)}
      where id = ${p.id}
    `;
    return { bandId: p.bandId, touched: items.map((i) => i.id), problems };
  });
  if (!res) return false;

  if (res.touched.length) {
    await syncFree([res.bandId]);
    // Paid: any other checkout still open for the same sessions goes.
    await closeOpenPayments(res.touched);
    await confirmSettled(waiting, { paid: true });
  }
  if (res.problems.length) {
    await alertAlex(res.bandId, 'Rehearsal payment needs a look', [
      ...res.problems,
      `Square payment: ${v.paymentId}. If they should get money back, refund it in the Square dashboard; the site picks it up.`,
    ]);
  }
  return true;
}

// Asks Square whether a checkout has been paid, and records it if so. For when
// the webhook hasn't (yet) told us. Never throws.
export async function checkWithSquare(orderId: string): Promise<boolean> {
  if (!isSquareSyncEnabled()) return false;
  try {
    const paid = await findOrderPayment(orderId);
    if (!paid) return false;
    return await recordPayment({ orderId, paymentId: paid.paymentId, amountCents: paid.amountCents });
  } catch (e) {
    console.error(`[rehearsal] could not check order ${orderId} with Square`, e);
    return false;
  }
}

// Every unpaid checkout from the last week (daily job), or just these bookings'.
// Withdrawn ones too: a payment can land as the link is being deleted.
export async function checkOpenPayments(bookingIds?: number[]): Promise<number> {
  if (!isSquareSyncEnabled() || bookingIds?.length === 0) return 0;
  const rows = await sql<{ orderId: string }[]>`
    select square_order_id as "orderId" from rehearsal_payments p
    where status in ('open', 'closed') and square_payment_id is null and created_at > now() - interval '7 days'
      ${bookingIds ? sql`and exists (select 1 from rehearsal_payment_items i where i.payment_id = p.id and i.booking_id in ${sql(bookingIds)})` : sql``}
  `;
  let found = 0;
  for (const r of rows) if (await checkWithSquare(r.orderId)) found += 1;
  return found;
}

// The band is back from Square: where to send them. Null = unknown or old key.
export async function finishCheckout(returnKey: string): Promise<{ token: string | null } | null> {
  const [p] = await sql<{ orderId: string; status: string; token: string | null }[]>`
    select p.square_order_id as "orderId", p.status, l.token
    from rehearsal_payments p
    left join rehearsal_band_links l on l.band_id = p.band_id and l.revoked_at is null
    where p.return_key = ${returnKey} and p.created_at > now() - interval '2 days'
  `;
  if (!p) return null;
  if (p.status === 'open' || p.status === 'closed') await checkWithSquare(p.orderId);
  return { token: p.token };
}

// --- refunds -----------------------------------------------------------------

export interface SquareRefund {
  refundId: string;
  paymentId: string;
  amountCents: number;
  status: string;
}

const FAILED = new Set(['FAILED', 'REJECTED']);

export type RefundOutcome = { ok: true; cents: number } | { ok: false; error: string; status: number };

// Alex refunds a cancelled session from admin: everything it still holds in
// card payments goes back to the card. Counted as soon as Square accepts it;
// the webhook then changes nothing, unless Square turns it down later.
// The payment stays locked while Square answers, so pressing twice (or the
// webhook getting here first) can't count it twice.
export async function refundSession(bookingId: number): Promise<RefundOutcome> {
  if (!isSquareSyncEnabled()) return { ok: false, status: 503, error: 'Refunds only work on the live site.' };
  const payments = await sql<{ id: number; bandId: number }[]>`
    select p.id::int as id, p.band_id::int as "bandId"
    from rehearsal_payment_items i join rehearsal_payments p on p.id = i.payment_id
    where i.booking_id = ${bookingId} and p.square_payment_id is not null and i.refunded_cents < i.amount_cents
    order by p.id
  `;
  let cents = 0;
  let error: string | null = null;
  for (const { id: paymentId } of payments) {
    try {
      const sent = await sql.begin(async (tx) => {
        const [p] = await tx<{ squareId: string }[]>`
          select square_payment_id as "squareId" from rehearsal_payments where id = ${paymentId} for update
        `;
        const [b] = await tx<{ leftCents: number; catalogueId: string; status: string; paymentStatus: string; priceCents: number; paidCents: number }[]>`
          select i.amount_cents - i.refunded_cents as "leftCents", b.catalogue_id as "catalogueId", b.status,
                 b.payment_status as "paymentStatus", b.price_cents as "priceCents", b.paid_cents as "paidCents"
          from rehearsal_payment_items i join rehearsal_bookings b on b.id = i.booking_id
          where i.payment_id = ${paymentId} and b.id = ${bookingId}
          for update of b
        `;
        // Never more than the session is down as paid.
        const amount = b?.status === 'cancelled' ? Math.min(b.leftCents, b.paidCents) : 0;
        if (amount <= 0) return { cents: 0, failed: false };
        const [{ n }] = await tx<{ n: number }[]>`
          select count(*)::int as n from rehearsal_refunds where payment_id = ${paymentId} and booking_id = ${bookingId}
        `;
        const r = await refundPayment({
          paymentId: p.squareId,
          amountCents: amount,
          key: `rehearsal-${paymentId}-${bookingId}-${n}`,
          reason: `Rehearsal ${b.catalogueId} cancelled`,
        });
        const failed = FAILED.has(r.status);
        await tx`
          insert into rehearsal_refunds (square_refund_id, payment_id, amount_cents, booking_id, failed_at)
          values (${r.refundId}, ${paymentId}, ${amount}, ${bookingId}, ${failed ? new Date() : null})
        `;
        if (failed) return { cents: 0, failed };
        await applyRefund(tx, paymentId, { ...b, bookingId }, amount);
        return { cents: amount, failed };
      });
      cents += sent.cents;
      if (sent.failed) error = 'Square turned the refund down.';
    } catch (e) {
      console.error(`[rehearsal] refund of booking ${bookingId} (payment ${paymentId}) failed`, e);
      error = 'The refund didn’t go through.';
    }
  }
  if (payments.length) await syncFree([payments[0].bandId]);
  if (error) return { ok: false, status: 502, error: cents ? `${error} ${money(cents)} of it did.` : error };
  if (cents === 0) return { ok: false, status: 409, error: 'There’s no card payment left to refund on that session.' };
  return { ok: true, cents };
}

// One session's part of a refund: on the payment, the booking and, once all of
// it has gone back, the payment's status.
async function applyRefund(
  tx: TransactionSql,
  paymentId: number,
  b: { bookingId: number; status: string; paymentStatus: string; priceCents: number; paidCents: number },
  cents: number,
): Promise<void> {
  const next = afterRefund(b, cents);
  await tx`
    update rehearsal_payment_items set refunded_cents = refunded_cents + ${cents}
    where payment_id = ${paymentId} and booking_id = ${b.bookingId}
  `;
  await tx`
    update rehearsal_bookings
    set paid_cents = ${next.paidCents}, price_cents = ${next.priceCents}, payment_status = ${next.paymentStatus}, updated_at = now()
    where id = ${b.bookingId}
  `;
  await tx`
    update rehearsal_payments set status = 'refunded'
    where id = ${paymentId} and not exists (
      select 1 from rehearsal_payment_items i where i.payment_id = ${paymentId} and i.refunded_cents < i.amount_cents
    )
  `;
}

// Square turned down a refund it had accepted: the session holds the money
// again, so it goes back on To refund.
async function undoRefund(tx: TransactionSql, refundId: string): Promise<string> {
  const [r] = await tx<{ paymentId: number; bookingId: number; cents: number }[]>`
    update rehearsal_refunds set failed_at = now()
    where square_refund_id = ${refundId} and booking_id is not null and failed_at is null
    returning payment_id::int as "paymentId", booking_id::int as "bookingId", amount_cents as cents
  `;
  if (!r) return '';
  await tx`
    update rehearsal_payment_items set refunded_cents = refunded_cents - ${r.cents}
    where payment_id = ${r.paymentId} and booking_id = ${r.bookingId}
  `;
  await tx`update rehearsal_payments set status = 'paid' where id = ${r.paymentId}`;
  const [b] = await tx<{ catalogueId: string }[]>`
    update rehearsal_bookings
    set paid_cents = paid_cents + ${r.cents},
        payment_status = case when payment_status = 'refunded' then 'paid' else payment_status end, updated_at = now()
    where id = ${r.bookingId}
    returning catalogue_id as "catalogueId"
  `;
  return `Square couldn’t refund ${money(r.cents)} for ${b.catalogueId}, so the band doesn’t have it. It’s back under To refund. Try again there, or look at it in the Square dashboard.`;
}

// Records how a refund ended, from Square's webhook: ones Alex made in the
// Square dashboard, and ones from here. False = not a rehearsal payment.
export async function recordRefund(v: SquareRefund): Promise<boolean> {
  const res = await sql.begin(async (tx) => {
    const [p] = await tx<{ id: number; bandId: number }[]>`
      select id::int as id, band_id::int as "bandId" from rehearsal_payments where square_payment_id = ${v.paymentId} for update
    `;
    if (!p) return null;
    if (FAILED.has(v.status)) return { bandId: p.bandId, problem: await undoRefund(tx, v.refundId) };
    // Square sends a refund as pending first; only count it once it's through.
    if (v.status !== 'COMPLETED') return { bandId: p.bandId, problem: '' };
    const added = await tx`
      insert into rehearsal_refunds (square_refund_id, payment_id, amount_cents)
      values (${v.refundId}, ${p.id}, ${v.amountCents})
      on conflict (square_refund_id) do nothing
      returning square_refund_id
    `;
    if (added.length === 0) return { bandId: p.bandId, problem: '' };

    const items = await tx<
      { bookingId: number; leftCents: number; catalogueId: string; status: string; paymentStatus: string; priceCents: number; paidCents: number }[]
    >`
      select b.id::int as "bookingId", i.amount_cents - i.refunded_cents as "leftCents", b.catalogue_id as "catalogueId",
             b.status, b.payment_status as "paymentStatus", b.price_cents as "priceCents", b.paid_cents as "paidCents"
      from rehearsal_payment_items i join rehearsal_bookings b on b.id = i.booking_id
      where i.payment_id = ${p.id}
      order by b.id
      for update of b
    `;
    const parts = allocateRefund(items.map((i) => ({ ...i, cancelled: i.status === 'cancelled' })), v.amountCents);
    if (!parts) {
      return {
        bandId: p.bandId,
        problem: `You refunded ${money(v.amountCents)} of a payment covering ${items.map((i) => i.catalogueId).join(', ')}, and it isn’t clear which session it was for, so nothing changed on the site. If it settles a cancelled one, press “Not refunding” next to it under To refund to clear it.`,
      };
    }
    for (const part of parts) {
      await applyRefund(tx, p.id, items.find((i) => i.bookingId === part.bookingId)!, part.cents);
    }
    return { bandId: p.bandId, problem: '' };
  });
  if (!res) return false;
  await syncFree([res.bandId]);
  if (res.problem) await alertAlex(res.bandId, 'Rehearsal refund needs a look', [res.problem]);
  return true;
}

// Never throws: the money is already recorded by the time this runs.
async function alertAlex(bandId: number, subject: string, lines: string[]): Promise<void> {
  try {
    const [band] = await sql<{ name: string }[]>`select name from rehearsal_bands where id = ${bandId}`;
    await sendAdminAlertEmail(`${subject}: ${band?.name ?? 'a band'}`, [...lines, '', `${SITE_URL}/admin/rehearsal/bands/${bandId}`]);
  } catch (e) {
    console.error('[rehearsal] payment alert failed', e);
  }
}
