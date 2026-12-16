import { NextResponse } from 'next/server';
import { finishCheckout } from '@/lib/rehearsal/payments';

// Where Square sends a band after paying for a rehearsal. Makes sure the
// payment is recorded (Square's webhook may not have arrived yet), then sends
// them to their booking page. Square only ever sees this one-off key, not the
// band's private link.
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const done = /^[A-Za-z0-9_-]{24,64}$/.test(key) ? await finishCheckout(key) : null;
  const to = done?.token ? `/rehearsal/book/${done.token}?paid=1` : '/rehearsal';
  const res = NextResponse.redirect(new URL(to, request.url), 302);
  res.headers.set('Referrer-Policy', 'no-referrer');
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
