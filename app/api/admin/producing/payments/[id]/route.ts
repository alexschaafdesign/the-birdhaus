import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validatePayment } from '@/lib/producing/shared';
import { deletePayment, updatePayment } from '@/lib/producing/data';

// Producing: edit a payment (it stays on its project).
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  if (!/^\d+$/.test(raw)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = validatePayment(await request.json().catch(() => null), 0);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { receivedOn, amountCents, method, note } = parsed.value;
  const result = await updatePayment(Number(raw), { receivedOn, amountCents, method, note });
  if (result === 'missing') return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (result === 'amount-locked')
    return NextResponse.json({ error: 'The amount is the total of the sessions it paid for, so it can’t change.' }, { status: 409 });
  return NextResponse.json({ ok: true });
}

// Producing: remove a payment entered by mistake.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  if (!/^\d+$/.test(raw) || !(await deletePayment(Number(raw)))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
