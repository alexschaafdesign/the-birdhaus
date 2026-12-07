import { parseNightParam } from '@/lib/nights';
import { getScriptShow, requireScriptToken, scriptJson } from '@/lib/script-api/shows';

// One show by catalogue id (any casing), with set times. See ../route.ts.

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireScriptToken(request);
  if (denied) return denied;

  const parsed = parseNightParam((await params).id);
  const show = parsed.kind === 'bh' ? await getScriptShow(parsed.id) : null;
  return show ? scriptJson(show) : scriptJson({ error: 'Not found' }, 404);
}
