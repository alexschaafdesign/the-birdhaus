import { NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { getBandByToken } from '@/lib/rehearsal/bands';
import { claimVenmo, undoClaim } from '@/lib/rehearsal/venmo-claims';

// The band says they've paid by Venmo ("I've sent it"), or takes it back.
// Marks nothing paid: Alex confirms it. `totalCents` is what their page told
// them to send, so a price that changed meanwhile is caught.
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const band = await getBandByToken(token);
  if (!band) return NextResponse.json({ error: 'This booking link isn’t active.' }, { status: 404 });
  if (!(await checkRateLimit(`rehearsal-venmo:${band.id}:${getClientIp(request)}`, 20, 600))) {
    return NextResponse.json({ error: 'Too many tries — wait a few minutes and try again.' }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.undo === 'string') {
    const ok = await undoClaim(band.id, body.undo);
    return ok
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: 'Alex has already answered that one. Reload the page.' }, { status: 409 });
  }
  const ids: unknown = body?.bookingIds;
  if (!Array.isArray(ids) || ids.length > 50 || !ids.every((n) => Number.isInteger(n) && n > 0) || !Number.isInteger(body?.totalCents)) {
    return NextResponse.json({ error: 'Something went wrong — reload and try again.' }, { status: 400 });
  }
  const outcome = await claimVenmo(band.id, ids as number[], body.totalCents);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json({ ok: true });
}
