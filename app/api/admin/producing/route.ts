import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { isStream, validateProject } from '@/lib/producing/shared';
import { createProject } from '@/lib/producing/data';

// Producing and Design: start a project ({ stream, ...project }). The other
// routes here take either stream's ids.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!isStream(body?.stream)) return NextResponse.json({ error: 'Reload the page and try again.' }, { status: 400 });
  const parsed = validateProject(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  return NextResponse.json({ id: await createProject(body.stream, parsed.value) });
}
