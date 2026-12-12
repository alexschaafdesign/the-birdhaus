import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { updateBand, validateNewBand } from '@/lib/rehearsal/bands';

// Edit a band's contact details, notes, door code, comped flag, paying online, special rate and archived flag.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Bad band id' }, { status: 400 });
  const body = await request.json().catch(() => null);
  const parsed = validateNewBand(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const rateNotes = typeof body?.rateNotes === 'string' ? body.rateNotes : '';
  const doorCode = typeof body?.doorCode === 'string' ? body.doorCode : '';
  if (doorCode.trim().length > 100) return NextResponse.json({ error: 'Door code is too long (max 100 characters).' }, { status: 400 });
  // Special rate: dollars per session ("37.50"), blank = the rate card.
  const rawRate = typeof body?.specialRate === 'string' ? body.specialRate.trim().replace(/^\$/, '') : '';
  let specialRateCents: number | null = null;
  if (rawRate) {
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(rawRate)) return NextResponse.json({ error: 'Special rate must be a dollar amount, or blank.' }, { status: 400 });
    specialRateCents = Math.round(Number(rawRate) * 100);
  }
  const ok = await updateBand(id, { ...parsed.value, archived: body?.archived === true, rateNotes, doorCode, comped: body?.comped === true, prepay: body?.prepay === true, specialRateCents });
  if (!ok) return NextResponse.json({ error: 'Band not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
