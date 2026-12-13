import type { AdminBooking } from './decisions';
import { money } from './format.ts';
import { dueText } from './payment-label.ts';
import { owedCents } from './prepay.ts';

// What admin shows next to a session paid through Square first.
export interface PrepayView {
  id: number;
  price: string; // "$50"
  priceInput: string; // "50" / "37.50"
  canPrice: boolean;
  owed: string | null; // "$50 due by Mon 14 Dec"
  late: boolean;
  venmo: string | null; // "$20" they say they've sent on Venmo, not answered yet
  waived: boolean; // "Let it stand"
  refund: string | null; // "$50 paid by card" on a cancelled session
  cardRefund: string | null; // "$50" Refund can send back to their card; null = paid another way
}

export function prepayView(b: AdminBooking, now: Date): PrepayView {
  const owed = owedCents(b);
  const back = b.status === 'cancelled' && b.paidCents > 0 && !b.refundWaivedAt;
  return {
    id: b.id,
    price: money(b.priceCents),
    priceInput: (b.priceCents / 100).toFixed(b.priceCents % 100 ? 2 : 0),
    canPrice: b.status === 'pending' || b.status === 'confirmed',
    owed: owed ? `${money(owed)} due ${dueText(b.startsAt, b.dueAt, now)}` : null,
    late: owed > 0 && !b.venmoKey && (!b.dueAt || b.dueAt <= now),
    venmo: b.venmoKey ? money(b.venmoCents ?? 0) : null,
    waived: b.payWaivedAt !== null,
    refund: back ? `${money(b.paidCents)} paid by ${b.cardCents || b.paymentProvider === 'square' ? 'card' : (b.paymentProvider ?? 'hand')}` : null,
    cardRefund: b.cardCents ? money(b.cardCents) : null,
  };
}
