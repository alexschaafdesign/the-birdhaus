import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validateSonghaus } from '@/lib/songhaus/shared';
import { deleteSonghaus, updateSonghaus } from '@/lib/songhaus/data';

// Songhaus: correct an entry, or raise its amount when more donations come in.
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  if (!/^\d+$/.test(raw)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = validateSonghaus(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!(await updateSonghaus(Number(raw), parsed.value))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

// Songhaus: remove an entry made by mistake.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  if (!/^\d+$/.test(raw) || !(await deleteSonghaus(Number(raw)))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
