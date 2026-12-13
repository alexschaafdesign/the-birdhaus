import { money, shortDay } from './format.ts';

// How a confirmed session's payment reads on the band's own page. PURE.
export type PaymentTone = 'done' | 'due' | 'quiet';

export interface PaymentLabel {
  text: string;
  tone: PaymentTone;
}

export function bandPaymentLabel(
  // owedCents / dueAt: a session paid through Square first (prepay.ts); 0 otherwise.
  b: { id: number; startsAt: Date; paymentStatus: string; owedCents?: number; dueAt?: Date | null; venmoKey?: string | null },
  opts: { noCharge: boolean; willBeFree: number[]; now: Date },
): PaymentLabel {
  if (b.paymentStatus === 'free') return { text: 'Free session', tone: 'done' };
  if (b.paymentStatus === 'paid') return { text: 'Paid', tone: 'done' };
  if (b.paymentStatus === 'refunded') return { text: 'Refunded', tone: 'quiet' };
  if (b.paymentStatus === 'comped' || opts.noCharge) return { text: 'No charge', tone: 'quiet' };
  if (opts.willBeFree.includes(b.id)) return { text: 'Free once the 3 before it are paid', tone: 'quiet' };
  if (b.owedCents && b.venmoKey) return { text: 'Venmo sent, waiting for Alex to check', tone: 'quiet' };
  if (b.owedCents) {
    const late = !b.dueAt || b.dueAt <= opts.now;
    return { text: `${money(b.owedCents)} to pay ${dueText(b.startsAt, b.dueAt ?? null, opts.now)}`, tone: late ? 'due' : 'quiet' };
  }
  return b.startsAt <= opts.now ? { text: 'Not paid yet', tone: 'due' } : { text: 'To pay', tone: 'quiet' };
}

// "by Mon 16 Nov", "before you come" (approved less than 48 hours ahead), "now"
export function dueText(startsAt: Date, dueAt: Date | null, now: Date): string {
  if (!dueAt || dueAt <= now) return 'now';
  return dueAt.getTime() === startsAt.getTime() ? 'before you come' : `by ${shortDay(dueAt)}`;
}
