import { isCalendarDate } from '@/lib/script-api/shared';
import { listScriptShows, requireScriptToken, scriptJson } from '@/lib/script-api/shows';

// Read-only show list for local scripts: ids, folder names and lineups.
// Bearer BH_SCRIPT_TOKEN, separate from the admin login.
// ?since=YYYY-MM-DD keeps shows on or after that date.

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = requireScriptToken(request);
  if (denied) return denied;

  const since = new URL(request.url).searchParams.get('since');
  if (since !== null && !isCalendarDate(since)) {
    return scriptJson({ error: 'since must be a date, YYYY-MM-DD' }, 400);
  }
  return scriptJson({ shows: await listScriptShows(since) });
}
