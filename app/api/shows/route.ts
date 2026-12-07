import { isCalendarDate, parseTimestamp } from '@/lib/script-api/shared';
import { listScriptShows, requireScriptToken, scriptJson } from '@/lib/script-api/shows';

// Read-only show list for local scripts, drafts and cancelled shows included:
// ids, folder names, lineups, image files.
// Bearer BH_SCRIPT_TOKEN, separate from the admin login.
// ?since=YYYY-MM-DD keeps shows on or after that date. ?updated_since=<ISO
// timestamp> keeps shows changed since then; for polling, pass back the last
// response's next_updated_since. Deleted shows just stop appearing, so a script
// needs the full list now and then to notice.

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = requireScriptToken(request);
  if (denied) return denied;

  const query = new URL(request.url).searchParams;
  const since = query.get('since');
  if (since !== null && !isCalendarDate(since)) {
    return scriptJson({ error: 'since must be a date, YYYY-MM-DD' }, 400);
  }
  const updatedParam = query.get('updated_since');
  const updatedSince = updatedParam === null ? null : parseTimestamp(updatedParam);
  if (updatedParam !== null && updatedSince === null) {
    return scriptJson({ error: 'updated_since must be a timestamp like 2026-12-06T22:09:00Z' }, 400);
  }
  return scriptJson(await listScriptShows(since, updatedSince));
}
