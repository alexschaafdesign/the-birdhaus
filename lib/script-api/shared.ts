import { createHash, timingSafeEqual } from 'node:crypto';
import type { Show } from '../shows';
import { billedName, showNaming, to12h, to24h } from '../catalogue.ts';

// The pure half of the script API (GET /api/shows): the token check, the
// ?since= check and the output shape. The reads are in ./shows.ts.

// Checks "Authorization: Bearer <BH_SCRIPT_TOKEN>". An unset token refuses
// everything. Hashed first so the compare takes equal-length inputs.
export function checkScriptToken(header: string | null, token: string | undefined): 'ok' | 'unset' | 'denied' {
  const expected = token?.trim();
  if (!expected) return 'unset';
  const given = header?.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
  if (!given) return 'denied';
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(given), hash(expected)) ? 'ok' : 'denied';
}

// A real calendar day as YYYY-MM-DD (so not 2026-02-30).
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001') return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export type ScriptStatus = 'upcoming' | 'past' | 'cancelled' | 'postponed';

export type ScriptShow = {
  id: string;
  date: string;
  title: string;
  folder: string;
  seriesTag: string | null;
  status: ScriptStatus;
  bands: Array<{ id: string; name: string; slug: string | null; setStart?: string | null }>;
};

export type ScriptShowInput = Pick<Show, 'catalogueId' | 'date' | 'title' | 'bands' | 'series'>;

// The whole response for a show, field by field: scripts get nothing that
// isn't listed here. Never spread a show or a band into it. `setStarts`, when
// given, adds each set's start as 24-hour "20:15", or null when unknown.
export function toScriptShow(
  show: ScriptShowInput,
  status: ScriptStatus,
  bandSlugs: Map<number, string>,
  setStarts?: Array<string | null | undefined>
): ScriptShow {
  const { id, folder, setIds, seriesTag } = showNaming(show);
  return {
    id,
    date: show.date,
    title: show.title,
    folder,
    seriesTag,
    status,
    bands: show.bands.map((band, i) => ({
      id: setIds[i],
      name: billedName(band),
      slug: (typeof band !== 'string' && band.bandId != null && bandSlugs.get(Number(band.bandId))) || null,
      ...(setStarts && { setStart: clock(setStarts[i]) }),
    })),
  };
}

// Via to12h, which settles a time with no am/pm. null for "TBA" and the like.
function clock(time: string | null | undefined): string | null {
  const value = to24h(to12h(time ?? undefined) ?? undefined);
  return value && /^\d{2}:\d{2}$/.test(value) ? value : null;
}
