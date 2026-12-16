import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validateWork } from '@/lib/producing/shared';
import { addWork, getProject } from '@/lib/producing/data';

// Producing: log a session on a project (date, hours, what's owed).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const raw = (await params).id;
  const project = /^\d+$/.test(raw) ? await getProject(Number(raw)) : null;
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const parsed = validateWork(await request.json().catch(() => null), project.id);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  await addWork(parsed.value);
  return NextResponse.json({ ok: true });
}
