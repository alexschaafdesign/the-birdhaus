import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { deleteBlackout, parseBlackout, updateSession } from '@/lib/rehearsal/blackouts';
import { sessionLabel } from '@/lib/rehearsal/format';

// Edit a producing or design session (day, times, note, project). Same body as
// adding one. Confirmed rehearsals it now lands on are flagged and listed back.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Bad id' }, { status: 400 });
  const parsed = parseBlackout(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const hit = await updateSession(id, parsed.value);
  if (!hit) return NextResponse.json({ error: 'That session wasn’t found. Reload the page.' }, { status: 404 });
  return NextResponse.json({
    ok: true,
    conflicts: hit.map((b) => `${sessionLabel(b.startsAt, b.endsAt)} · ${b.bandName} (${b.catalogueId})`),
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Bad id' }, { status: 400 });
  if (!(await deleteBlackout(id))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
