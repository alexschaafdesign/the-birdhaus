import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { bookingsByIds, setPaymentStatus, type PaymentMethod, type PaymentStatus } from '@/lib/rehearsal/decisions';
import { confirmSettled, waitingToPay } from '@/lib/rehearsal/payments';

type Settable = Exclude<PaymentStatus, 'free'>; // free is earned, not set
const STATUSES: Settable[] = ['unpaid', 'paid', 'comped', 'refunded'];
const PROVIDERS: PaymentMethod[] = ['venmo', 'cash', 'square'];

// One-click payment status on a confirmed booking. `provider` says how it
// was actually paid (defaults to the method the band chose). A session they had
// to pay for first gets its confirmation email once it's marked.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await params).id);
  const body = await request.json().catch(() => null);
  const status = body?.status as Settable;
  if (!Number.isInteger(id) || id <= 0 || !STATUSES.includes(status)) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  const provider = PROVIDERS.includes(body?.provider) ? (body.provider as PaymentMethod) : undefined;
  const [booking] = await bookingsByIds([id]);
  const waiting = booking?.prepay ? await waitingToPay(booking.bandId) : [];
  const ok = await setPaymentStatus(id, status, provider);
  if (!ok && booking?.prepay && booking.paymentProvider === 'square') {
    return NextResponse.json({ error: 'This was paid through Square. Refund it there and it updates here.' }, { status: 409 });
  }
  if (!ok) return NextResponse.json({ error: 'Only confirmed rehearsals take a payment status.' }, { status: 409 });
  await confirmSettled(waiting, { paid: status === 'paid' });
  return NextResponse.json({ ok: true });
}
