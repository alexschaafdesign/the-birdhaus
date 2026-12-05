import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validateProject } from '@/lib/producing/shared';
import { createProject } from '@/lib/producing/data';

// Producing: start a project.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const parsed = validateProject(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  return NextResponse.json({ id: await createProject(parsed.value) });
}
