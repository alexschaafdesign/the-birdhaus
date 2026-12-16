import type { AdminBooking } from './decisions';
import { money } from './format.ts';
import { owedCents } from './prepay.ts';

// What admin shows next to a session with a saved price.
export interface PrepayView {
  id: number;
  price: string; // "$50"
  priceInput: string; // "50" / "37.50"
  canPrice: boolean;
  owed: string | null; // "$50 not paid yet"
  refund: string | null; // "$50 paid by card" on a cancelled session
  cardRefund: string | null; // "$50" Refund can send back to their card; null = paid another way
}

export function prepayView(b: AdminBooking): PrepayView {
  const owed = owedCents(b);
  const back = b.status === 'cancelled' && b.paidCents > 0 && !b.refundWaivedAt;
  return {
    id: b.id,
    price: money(b.priceCents),
    priceInput: (b.priceCents / 100).toFixed(b.priceCents % 100 ? 2 : 0),
    canPrice: b.status === 'pending' || b.status === 'confirmed',
    owed: owed ? `${money(owed)} not paid yet` : null,
    refund: back ? `${money(b.paidCents)} paid by ${b.cardCents || b.paymentProvider === 'square' ? 'card' : (b.paymentProvider ?? 'hand')}` : null,
    cardRefund: b.cardCents ? money(b.cardCents) : null,
  };
}
