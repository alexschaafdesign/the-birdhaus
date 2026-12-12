// How a confirmed session's payment reads on the band's own page. PURE.
export type PaymentTone = 'done' | 'due' | 'quiet';

export interface PaymentLabel {
  text: string;
  tone: PaymentTone;
}

export function bandPaymentLabel(
  b: { id: number; startsAt: Date; paymentStatus: string },
  opts: { noCharge: boolean; willBeFree: number[]; now: Date },
): PaymentLabel {
  if (b.paymentStatus === 'free') return { text: 'Free session', tone: 'done' };
  if (b.paymentStatus === 'paid') return { text: 'Paid', tone: 'done' };
  if (b.paymentStatus === 'refunded') return { text: 'Refunded', tone: 'quiet' };
  if (b.paymentStatus === 'comped' || opts.noCharge) return { text: 'No charge', tone: 'quiet' };
  if (opts.willBeFree.includes(b.id)) return { text: 'Free once the 3 before it are paid', tone: 'quiet' };
  return b.startsAt <= opts.now ? { text: 'Not paid yet', tone: 'due' } : { text: 'To pay', tone: 'quiet' };
}
