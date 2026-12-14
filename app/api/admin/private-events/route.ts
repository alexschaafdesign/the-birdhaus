import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validatePrivateEvent } from '@/lib/private-events/shared';
import { addPrivateEvent } from '@/lib/private-events/data';

// Private events: record what an event brought in.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = validatePrivateEvent(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  await addPrivateEvent(parsed.value);
  return NextResponse.json({ ok: true });
}
