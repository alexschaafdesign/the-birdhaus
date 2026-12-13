import { NextResponse } from 'next/server';
import { linkSecret, verifyLink } from '@/lib/rehearsal/signed-links';
import { cancelAdminBooking } from '@/lib/rehearsal/admin-bookings';
import { bookingsByIds, bookingsByRequest, isLivePending, waiveDue } from '@/lib/rehearsal/decisions';
import { decide } from '@/lib/rehearsal/decide';
import { checkOpenPayments, confirmSettled, waitingToPay } from '@/lib/rehearsal/payments';
import { answerClaim } from '@/lib/rehearsal/venmo-claims';
import { isCleared } from '@/lib/rehearsal/prepay';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

// The POST behind the confirm page that Alex's email links open. The signed
// token is the authorisation (7-day expiry); opening the link alone never
// changes anything.

export async function POST(request: Request) {
  if (!(await checkRateLimit(`rehearsal-review:${getClientIp(request)}`, 30, 600))) {
    return NextResponse.json({ error: 'Too many tries — wait a few minutes.' }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token : '';
  const v = verifyLink(token, linkSecret());
  if (!v.ok) {
    return NextResponse.json(
      { error: v.reason === 'expired' ? 'This link has expired — use Requests in admin.' : 'This link isn’t valid.' },
      { status: 400 },
    );
  }
  const p = v.payload;
  // A Venmo payment they say they've sent.
  if (p.a === 'gotit' || p.a === 'notthere') {
    const message = p.k ? await answerClaim(p.k, p.a) : null;
    if (!message) return NextResponse.json({ error: 'Already sorted, or the band took it back.' }, { status: 409 });
    return NextResponse.json({ ok: true, message });
  }
  // A session that wasn't paid for in time.
  if (p.a === 'release' || p.a === 'letstand') {
    const id = p.b!;
    await checkOpenPayments([id]); // they may have paid since the email
    const [b] = await bookingsByIds([id]);
    if (!b || b.status !== 'confirmed' || isCleared(b)) {
      return NextResponse.json({ error: 'Nothing left to do here — it’s been paid, cancelled or already sorted.' }, { status: 409 });
    }
    if (p.a === 'release') {
      const reason = typeof body?.reason === 'string' ? body.reason.slice(0, 2000) : '';
      const outcome = await cancelAdminBooking(id, { email: true, reason });
      if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
      return NextResponse.json({ ok: true, changed: [id], emailed: outcome.emailed });
    }
    const waiting = await waitingToPay(b.bandId);
    await waiveDue(id);
    await confirmSettled(waiting);
    return NextResponse.json({ ok: true, changed: [id], emailed: true });
  }
  const list = p.k ? await bookingsByRequest(p.k) : await bookingsByIds([p.b!]);
  const ids = list.filter((b) => (p.a === 'approve' ? isLivePending(b) : b.status === 'pending')).map((b) => b.id);
  if (ids.length === 0) {
    return NextResponse.json({ error: 'Nothing left to do here — it was already decided, expired or started.' }, { status: 409 });
  }
  const reason = typeof body?.reason === 'string' ? body.reason.slice(0, 2000) : '';
  const result = await decide(p.a, ids, reason);
  return NextResponse.json({ ok: true, ...result });
}
