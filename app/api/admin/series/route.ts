import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { requireAdmin } from '@/lib/admin-session';
import { slugify } from '@/lib/shows';
import { getSeriesOptions } from '@/lib/series';

// Auth is enforced centrally in proxy.ts for all /api/admin/* routes.

function nullableTrim(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return value.trim() || null;
}

// Every series, with the next night number, for the show form's picker.
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json(await getSeriesOptions());
}

// Create a series. Name (case-insensitive) and slug are unique: 409 on a clash.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const name = nullableTrim(body?.name);
  if (!name) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 });
  }
  const slug = slugify(nullableTrim(body?.slug) ?? name);
  if (!slug) {
    return NextResponse.json({ error: 'Slug needs at least one letter or number' }, { status: 400 });
  }

  try {
    const [row] = await sql<Array<{ id: string }>>`
      insert into series (name, slug, tagline, description_markdown, flyer)
      values (
        ${name}, ${slug}, ${nullableTrim(body.tagline)},
        ${typeof body.description === 'string' ? body.description.trim() : ''}, ${nullableTrim(body.flyer)}
      )
      returning id
    `;
    return NextResponse.json({ id: Number(row.id) }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'A series with this name or slug already exists' }, { status: 409 });
    }
    throw error;
  }
}
