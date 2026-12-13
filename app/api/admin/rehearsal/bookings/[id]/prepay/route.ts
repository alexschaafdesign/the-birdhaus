import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { bookingsByIds, markRefundGiven, setBookingPrice, waiveDue, waiveRefund } from '@/lib/rehearsal/decisions';
import { checkOpenPayments, confirmSettled, refundSession, waitingToPay } from '@/lib/rehearsal/payments';

// Alex's side of a session paid online first: change its price, let it stand
// unpaid, or settle what happens to the money after a cancellation.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Bad booking id' }, { status: 400 });
  const body = await request.json().catch(() => null);
  const [booking] = await bookingsByIds([id]);
  if (!booking?.prepay) return NextResponse.json({ error: 'That session isn’t paid online.' }, { status: 404 });

  let ok = false;
  if (body?.action === 'price') {
    const raw = typeof body.price === 'string' ? body.price.trim().replace(/^\$/, '') : '';
    if (!/^\d{1,4}(\.\d{1,2})?$/.test(raw)) return NextResponse.json({ error: 'The price must be a dollar amount, like 40.' }, { status: 400 });
    await checkOpenPayments([id]); // paid at the old price a moment ago?
    const waiting = await waitingToPay(booking.bandId);
    ok = await setBookingPrice(id, Math.round(Number(raw) * 100));
    await confirmSettled(waiting); // dropped to $0, or to what they've paid
  } else if (body?.action === 'letstand') {
    const waiting = await waitingToPay(booking.bandId);
    ok = await waiveDue(id);
    await confirmSettled(waiting);
  } else if (body?.action === 'refund') {
    const refund = await refundSession(id);
    if (!refund.ok) return NextResponse.json({ error: refund.error }, { status: refund.status });
    ok = true;
  } else if (body?.action === 'refunded') {
    ok = await markRefundGiven(id);
  } else if (body?.action === 'norefund') {
    ok = await waiveRefund(id);
  } else {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  if (!ok) return NextResponse.json({ error: 'That changed in the meantime. Reload and check.' }, { status: 409 });
  return NextResponse.json({ ok: true });
}
