import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { replaceShareLink, revokeShareLink } from '@/lib/producing/data';

// Producing: a project's client link. POST = make or replace it (an old one
// stops working); DELETE = turn it off.

function idOf(raw: string) {
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = idOf((await params).id);
  if (!id || !(await replaceShareLink(id))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = idOf((await params).id);
  if (!id) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  await revokeShareLink(id);
  return NextResponse.json({ ok: true });
}
