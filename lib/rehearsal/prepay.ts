import { estimateCents, type RateCardInput } from './estimate.ts';

// Paying through Square before a session. PURE (loading, saving and Square
// live in payments.ts and payment-links.ts).
//
// - Only bookings with `prepay` are part of this; it's copied from the band's
//   switch when the session is booked.
// - The price is saved on the booking: the band's special rate, else the rate
//   card for its length. Alex can change it.
// - Due 48 hours before the session, or before it starts when approved later.
// - Until it's settled the band doesn't get the address or door code from it.

export const PAY_HOURS_BEFORE = 48;

export function prepayPrice(minutes: number, specialRateCents: number | null, rates: RateCardInput): number {
  return specialRateCents ?? estimateCents(minutes, rates);
}

export function dueAt(start: Date, now: Date): Date {
  const due = new Date(start.getTime() - PAY_HOURS_BEFORE * 3_600_000);
  return due > now ? due : start;
}

export interface Payable {
  kind: string;
  status: string;
  prepay: boolean;
  bandComped: boolean;
  paymentStatus: string;
  priceCents: number;
  paidCents: number;
  payWaivedAt: Date | null;
}

// What's left to pay online. 0 for anything that isn't a confirmed, unpaid
// prepay session (free, comped, hand-marked paid, the old way of paying…).
export function owedCents(b: Omit<Payable, 'payWaivedAt'>): number {
  if (!b.prepay || b.bandComped || b.kind !== 'rehearsal' || b.status !== 'confirmed' || b.paymentStatus !== 'unpaid') return 0;
  return Math.max(0, b.priceCents - b.paidCents);
}

// Sorted as far as coming in goes: nothing left to pay, or Alex let it stand.
export function isCleared(b: Payable): boolean {
  return owedCents(b) === 0 || b.payWaivedAt !== null;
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
