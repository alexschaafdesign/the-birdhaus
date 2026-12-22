import { NextResponse } from 'next/server';
import { sendActivityDigest } from '@/lib/activity-digest';
import { isDigestHour } from '@/lib/activity-digest-email';

// RSVP + advance-ticket digest at 10am and 9pm Central. vercel.json fires it at
// the summer and winter UTC hour for each; the off one is skipped here. Not
// under /api/admin, so proxy.ts doesn't gate it: Vercel Cron sends
// `Authorization: Bearer <CRON_SECRET>`, required here.

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 500 });
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDigestHour(new Date())) return NextResponse.json({ ok: true, skipped: 'not 10am or 9pm Central' });
  return NextResponse.json({ ok: true, ...(await sendActivityDigest()) });
}
