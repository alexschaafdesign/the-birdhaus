import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validateWork } from '@/lib/producing/shared';
import { deleteWork, updateWork } from '@/lib/producing/data';

// Producing: edit a logged session (it stays on its project).
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  if (!/^\d+$/.test(raw)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = validateWork(await request.json().catch(() => null), 0);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { workedOn, hours, amountCents, note } = parsed.value;
  const result = await updateWork(Number(raw), { workedOn, hours, amountCents, note });
  if (result === 'missing') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (result === 'amount-locked')
    return NextResponse.json({ error: 'It’s paid, so what’s owed can’t change. Remove the payment first.' }, { status: 409 });
  return NextResponse.json({ ok: true });
}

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
