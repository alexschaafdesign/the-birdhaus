import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { createHold, parseHold } from '@/lib/rehearsal/holds';

// A rehearsal for a band typed in by name (not signed up): closes the time to
// bands, no email, no payment.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = parseHold(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const outcome = await createHold(parsed.value);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json(outcome);
}
