import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { editAdminBooking, parseAdminEdit } from '@/lib/rehearsal/admin-bookings';

// Alex edits one confirmed rehearsal (day, times, note), optionally emailing
// the band the new time.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Bad booking id' }, { status: 400 });
  const parsed = parseAdminEdit(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const outcome = await editAdminBooking(id, parsed.value);
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json(outcome);
}
