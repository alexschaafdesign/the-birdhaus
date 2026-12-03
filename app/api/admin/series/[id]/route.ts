import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { requireAdmin } from '@/lib/admin-session';
import { slugify } from '@/lib/shows';

// Auth is enforced centrally in proxy.ts for all /api/admin/* routes.

const TEXT_FIELD_MAP: Record<string, string> = {
  name: 'name',
  tagline: 'tagline',
  flyer: 'flyer',
};

function parseId(id: string): number | null {
  const parsed = Number(id);
  return Number.isInteger(parsed) ? parsed : null;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  const seriesId = parseId(id);
  if (seriesId === null) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const assignments: any[] = [];
  for (const [clientField, column] of Object.entries(TEXT_FIELD_MAP)) {
    if (!(clientField in body)) continue;
    const value = body[clientField];
    const trimmed = typeof value === 'string' ? value.trim() || null : null;
    if (clientField === 'name' && !trimmed) {
      return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 });
    }
    assignments.push(sql`${sql(column)} = ${trimmed}`);
  }
  if ('slug' in body) {
    const slug = typeof body.slug === 'string' ? slugify(body.slug) : '';
    if (!slug) {
      return NextResponse.json({ error: 'Slug needs at least one letter or number' }, { status: 400 });
    }
    assignments.push(sql`slug = ${slug}`);
  }
  if ('description' in body) {
    assignments.push(sql`description_markdown = ${typeof body.description === 'string' ? body.description.trim() : ''}`);
  }

  if (assignments.length === 0) {
    return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
  }

  const setClause = assignments.reduce(
    (acc, fragment) => (acc === null ? fragment : sql`${acc}, ${fragment}`),
    null
  );

  try {
    const [row] = await sql<Array<{ id: string }>>`
      update series
      set ${setClause}, updated_at = now()
      where id = ${seriesId}
      returning id
    `;
    if (!row) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'A series with this name or slug already exists' }, { status: 409 });
    }
    throw error;
  }
}

// Deleting a series leaves its shows alone: the FK is on delete set null, so
// each night just drops out of the group (its night number is cleared too).
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  const seriesId = parseId(id);
  if (seriesId === null) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  }
  await sql.begin(async (tx) => {
    await tx`update shows set series_number = null where series_id = ${seriesId}`;
    await tx`delete from series where id = ${seriesId}`;
  });
  return NextResponse.json({ ok: true });
}
