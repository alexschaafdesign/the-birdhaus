import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { blockedDays, createBlackout, parseBlackout } from '@/lib/rehearsal/blackouts';
import { sessionLabel } from '@/lib/rehearsal/format';

// Add a blackout. Confirmed bookings it lands on are flagged (not cancelled)
// and listed back so the page can warn.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = parseBlackout(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const hit = await createBlackout(parsed.value);
  return NextResponse.json({
    ok: true,
    conflicts: hit.map((b) => `${sessionLabel(b.startsAt, b.endsAt)} · ${b.bandName} (${b.catalogueId})`),
  });
}

// Is this date blocked for shows? (?date=YYYY-MM-DD) Any block covering the
// whole day counts, everything or shows-only. Read by the show form's warning.
export async function GET(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const date = new URL(request.url).searchParams.get('date') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: 'Bad date' }, { status: 400 });
  const notes = (await blockedDays(date, date)).get(date);
  return NextResponse.json({ blocked: Boolean(notes), notes: notes ?? [] });
}
