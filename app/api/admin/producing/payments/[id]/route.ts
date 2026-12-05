import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { deletePayment } from '@/lib/producing/data';

// Producing: remove a payment entered by mistake.
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  if (!/^\d+$/.test(raw) || !(await deletePayment(Number(raw)))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
