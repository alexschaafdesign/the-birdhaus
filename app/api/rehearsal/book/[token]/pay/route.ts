import { NextResponse } from 'next/server';
import { claimAlertSlot, sendAdminAlertEmail } from '@/lib/alerts';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { getBandByToken } from '@/lib/rehearsal/bands';
import { startCheckout } from '@/lib/rehearsal/payments';

// A band pays for one or more of its sessions: makes a Square checkout and
// returns its address. Token-authorised; prices come from the bookings, never
// from the request.

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const band = await getBandByToken(token);
  if (!band) return NextResponse.json({ error: 'This booking link isn’t active.' }, { status: 404 });
  if (!(await checkRateLimit(`rehearsal-pay:${band.id}:${getClientIp(request)}`, 20, 600))) {
    return NextResponse.json({ error: 'Too many tries — wait a few minutes and try again.' }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const ids: unknown = body?.bookingIds;
  if (!Array.isArray(ids) || !ids.every((n) => Number.isInteger(n) && n > 0)) {
    return NextResponse.json({ error: 'Something went wrong — reload and try again.' }, { status: 400 });
  }
  try {
    const outcome = await startCheckout(band.id, ids as number[]);
    if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    return NextResponse.json({ url: outcome.url });
  } catch (err) {
    console.error(`[rehearsal] checkout failed for band ${band.id}`, err);
    try {
      if (await claimAlertSlot('rehearsal-checkout-failure')) {
        await sendAdminAlertEmail(`Rehearsal checkout is failing (${band.name})`, [
          `Error: ${String(err)}`,
          '',
          'A band just tried to pay and couldn’t. Check Square. At most one of these emails an hour.',
        ]);
      }
    } catch (alertErr) {
      console.error('[rehearsal] checkout alert failed', alertErr);
    }
    return NextResponse.json({ error: 'Couldn’t open the payment page. Try again in a minute, or text Alex.' }, { status: 502 });
  }
}
