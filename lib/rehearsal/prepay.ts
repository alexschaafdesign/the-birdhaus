import { estimateCents, type RateCardInput } from './estimate.ts';

// What a session costs, and what's been paid for it. PURE (loading, saving and
// Square live in payments.ts and payment-links.ts).
//
// - Every band works the same way: the price is saved on the session when it's
//   booked (the band's special rate, else the rate card for its length; Alex
//   can change it), and the confirmation email says it and how to pay.
// - They pay whenever, however: Square on their booking page, Venmo or cash.
//   Nothing waits for it, and nobody is chased.
// - `prepay` on a booking means its price was saved this way. Sessions from
//   before, tours and comped bands have none. The band's own `prepay` switch,
//   due_at, pay_waived_at and the venmo_* columns (145, 147) aren't used any more.

export function prepayPrice(minutes: number, specialRateCents: number | null, rates: RateCardInput): number {
  return specialRateCents ?? estimateCents(minutes, rates);
}

export interface Payable {
  kind: string;
  status: string;
  prepay: boolean;
  bandComped: boolean;
  paymentStatus: string;
  priceCents: number;
  paidCents: number;
}

// What's left to pay. 0 for anything that isn't a confirmed, unpaid
// prepay session (free, comped, marked paid, no price saved…).
export function owedCents(b: Payable): number {
  if (!b.prepay || b.bandComped || b.kind !== 'rehearsal' || b.status !== 'confirmed' || b.paymentStatus !== 'unpaid') return 0;
  return Math.max(0, b.priceCents - b.paidCents);
}

// Paid or unpaid after the price or the amount paid changed. Only for
// sessions that are one of those two.
export function settledStatus(priceCents: number, paidCents: number): 'paid' | 'unpaid' {
  return paidCents > 0 && paidCents >= priceCents ? 'paid' : 'unpaid';
}

// --- refunds -----------------------------------------------------------------

export interface RefundItem {
  bookingId: number;
  cancelled: boolean;
  leftCents: number; // paid in this payment and not refunded yet
}

// Which sessions a Square refund is for. Square only gives an amount, so:
// everything that's left = all of them; a payment for one session = that one;
// otherwise the cancelled session it matches exactly, or all the cancelled ones
// together. Null = can't tell.
export function allocateRefund(items: RefundItem[], cents: number): Array<{ bookingId: number; cents: number }> | null {
  const open = items.filter((i) => i.leftCents > 0);
  const total = open.reduce((t, i) => t + i.leftCents, 0);
  if (cents <= 0 || cents > total) return null;
  if (cents === total) return open.map((i) => ({ bookingId: i.bookingId, cents: i.leftCents }));
  if (open.length === 1) return [{ bookingId: open[0].bookingId, cents }];
  const cancelled = open.filter((i) => i.cancelled);
  const match = cancelled.find((i) => i.leftCents === cents);
  if (match) return [{ bookingId: match.bookingId, cents }];
  const all = cancelled.reduce((t, i) => t + i.leftCents, 0);
  return all === cents ? cancelled.map((i) => ({ bookingId: i.bookingId, cents: i.leftCents })) : null;
}

// A session after part or all of its payment was refunded.
export function afterRefund(
  b: { status: string; paymentStatus: string; priceCents: number; paidCents: number },
  refundCents: number,
): { paidCents: number; priceCents: number; paymentStatus: string } {
  const paidCents = Math.max(0, b.paidCents - refundCents);
  // Free or comped: stays that way, the money just went back.
  if (b.paymentStatus !== 'paid') return { paidCents, priceCents: b.priceCents, paymentStatus: b.paymentStatus };
  if (paidCents === 0) return { paidCents, priceCents: b.priceCents, paymentStatus: 'refunded' };
  // Some money back on a session that stands is a lower price, not a debt.
  return { paidCents, priceCents: Math.min(b.priceCents, paidCents), paymentStatus: 'paid' };
}
