import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validatePrivateEvent } from '@/lib/private-events/shared';
import { deletePrivateEvent, updatePrivateEvent } from '@/lib/private-events/data';

// Private events: correct an entry.
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  if (!/^\d+$/.test(raw)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = validatePrivateEvent(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!(await updatePrivateEvent(Number(raw), parsed.value))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

// Private events: remove an entry made by mistake.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  if (!/^\d+$/.test(raw) || !(await deletePrivateEvent(Number(raw)))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
