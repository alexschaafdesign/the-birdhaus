import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { answerClaim } from '@/lib/rehearsal/venmo-claims';

// Check Venmo on Requests: did the payment a band says it sent arrive?
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (typeof body?.key !== 'string' || (body.answer !== 'gotit' && body.answer !== 'notthere')) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  const message = await answerClaim(body.key, body.answer);
  if (!message) return NextResponse.json({ error: 'Already sorted, or the band took it back.' }, { status: 409 });
  return NextResponse.json({ ok: true, message });
}
