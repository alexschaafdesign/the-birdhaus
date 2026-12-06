import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validateProject } from '@/lib/producing/shared';
import { deleteProject, updateProject } from '@/lib/producing/data';

// Producing: edit or delete a project. A project with money on it (payments
// or logged sessions) can't be deleted (mark it done instead), so money
// history stays.

function idOf(raw: string) {
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = idOf((await params).id);
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = validateProject(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!(await updateProject(id, parsed.value))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = idOf((await params).id);
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const result = await deleteProject(id);
  if (result === 'missing') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (result === 'has-payments') return NextResponse.json({ error: 'It has payments or logged sessions, so it stays. Mark it done instead.' }, { status: 409 });
  return NextResponse.json({ ok: true });
}
