import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { parseHeroInput, setHero } from '@/lib/home';

// Sets the home page hero (lib/home.ts): { kind: 'next' } turns featuring
// off; { kind: 'series', seriesId, label? } or { kind: 'show', showId,
// label? } features one. Used by /admin/home and the Feature on home buttons.
export async function PUT(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const input = parseHeroInput(await request.json().catch(() => null));
  if (!input) return NextResponse.json({ error: 'Invalid hero' }, { status: 400 });

  try {
    await setHero(input);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '23503') {
      return NextResponse.json({ error: 'That series or show no longer exists' }, { status: 404 });
    }
    throw error;
  }
  return NextResponse.json({ ok: true });
}
