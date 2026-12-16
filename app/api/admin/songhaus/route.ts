import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validateSonghaus } from '@/lib/songhaus/shared';
import { addSonghaus } from '@/lib/songhaus/data';

// Songhaus: record an event's donations.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = validateSonghaus(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  await addSonghaus(parsed.value);
  return NextResponse.json({ ok: true });
}
