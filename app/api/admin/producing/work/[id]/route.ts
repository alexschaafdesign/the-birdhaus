import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { deleteWork } from '@/lib/producing/data';

// Producing: remove a logged session entered by mistake. A paid one stays
// until its payment is removed.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  const result = /^\d+$/.test(raw) ? await deleteWork(Number(raw)) : 'missing';
  if (result === 'missing') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (result === 'paid') return NextResponse.json({ error: 'It’s paid. Remove the payment first.' }, { status: 409 });
  return NextResponse.json({ ok: true });
}
