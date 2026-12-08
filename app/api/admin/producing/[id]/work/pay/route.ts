import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validatePayWork } from '@/lib/producing/shared';
import { getProject, payWork } from '@/lib/producing/data';

// Producing: mark outstanding sessions paid. Records one payment for their
// total (it counts as the project's stream's income on the date given) and links them to it.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  const project = /^\d+$/.test(raw) ? await getProject(Number(raw)) : null;
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = validatePayWork(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = await payWork(project.id, parsed.value);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 409 });
  return NextResponse.json({ ok: true, amountCents: result.amountCents });
}
