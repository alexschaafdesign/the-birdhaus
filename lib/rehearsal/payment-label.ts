import { money } from './format.ts';

// How a confirmed session's payment reads on the band's own page. PURE.
export type PaymentTone = 'done' | 'due' | 'quiet';

export interface PaymentLabel {
  text: string;
  tone: PaymentTone;
}

export function bandPaymentLabel(
  // owedCents: a session paid through Square first (prepay.ts); 0 otherwise.
  b: { id: number; startsAt: Date; paymentStatus: string; owedCents?: number; venmoKey?: string | null },
  opts: { noCharge: boolean; willBeFree: number[]; now: Date },
): PaymentLabel {
  if (b.paymentStatus === 'free') return { text: 'Free session', tone: 'done' };
  if (b.paymentStatus === 'paid') return { text: 'Paid', tone: 'done' };
  if (b.paymentStatus === 'refunded') return { text: 'Refunded', tone: 'quiet' };
  if (b.paymentStatus === 'comped' || opts.noCharge) return { text: 'No charge', tone: 'quiet' };
  if (opts.willBeFree.includes(b.id)) return { text: 'Free once the 3 before it are paid', tone: 'quiet' };
  if (b.owedCents && b.venmoKey) return { text: 'Venmo sent, waiting for Alex to check', tone: 'quiet' };
  if (b.owedCents) {
    return { text: `${money(b.owedCents)} to pay ${dueText(b.startsAt, opts.now)}`, tone: b.startsAt <= opts.now ? 'due' : 'quiet' };
  }
  return b.startsAt <= opts.now ? { text: 'Not paid yet', tone: 'due' } : { text: 'To pay', tone: 'quiet' };
}

// "before you come", or "now" once it's started
export function dueText(startsAt: Date, now: Date): string {
  return startsAt <= now ? 'now' : 'before you come';
}
