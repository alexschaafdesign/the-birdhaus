import { createHash, timingSafeEqual } from 'node:crypto';
import type { Show } from '../shows';
import { billedName, showNaming, to12h, to24h } from '../catalogue.ts';
import { R2_PUBLIC_BASE } from '../r2-public.ts';

// The pure half of the script API (GET /api/shows): the token check, the
// query checks and the output shape. The reads are in ./shows.ts.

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

// ?updated_since=: an ISO timestamp with its timezone ("2026-12-06T22:09:00Z",
// or an offset), as UTC. null when it isn't one.
export function parseTimestamp(value: string): string | null {
  const m = value.match(/^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/);
  const d = new Date(value);
  return m && isCalendarDate(m[1]) && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

export type ScriptStatus = 'draft' | 'upcoming' | 'past' | 'cancelled';

export type ScriptFile = {
  kind: 'flyer' | 'photo';
  /** The object key in the public R2 bucket; null for older Cloudinary files. */
  key: string | null;
  filename: string;
  /** "image/jpeg", from the extension; null if it isn't a known one. */
  type: string | null;
  url: string;
};

// Field names are snake_case, like the query parameters.
export type ScriptShow = {
  /** shows.id. Permanent, unlike a draft's BH id, which follows its date. */
  show_id: number;
  id: string;
  date: string;
  title: string;
  folder: string;
  series_tag: string | null;
  status: ScriptStatus;
  updated_at: string;
  bands: Array<{ id: string; name: string; slug: string | null; set_start?: string | null }>;
  files: ScriptFile[];
};

export type ScriptShowInput = Pick<Show, 'catalogueId' | 'date' | 'title' | 'bands' | 'series' | 'flyer' | 'photos'> & {
  id: number | string;
  updatedAt: Date;
};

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
    show_id: Number(show.id),
    id,
    date: show.date,
    title: show.title,
    folder,
    series_tag: seriesTag,
    status,
    updated_at: show.updatedAt.toISOString(),
    bands: show.bands.map((band, i) => ({
      id: setIds[i],
      name: billedName(band),
      slug: (typeof band !== 'string' && band.bandId != null && bandSlugs.get(Number(band.bandId))) || null,
      ...(setStarts && { set_start: clock(setStarts[i]) }),
    })),
    files: [
      ...(show.flyer ? [toFile('flyer', show.flyer)] : []),
      ...(show.photos ?? []).map((p) => toFile('photo', p.url)),
    ],
  };
}

const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  avif: 'image/avif',
};

// Only the URL is stored, so the key and name are read off it. R2 names
// uploads itself; the name of the file someone picked isn't kept.
function toFile(kind: ScriptFile['kind'], url: string): ScriptFile {
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const bare = url.split(/[?#]/)[0];
  const key = bare.startsWith(`${R2_PUBLIC_BASE}/`) ? decode(bare.slice(R2_PUBLIC_BASE.length + 1)) : null;
  const filename = key?.split('/').pop() ?? decode(bare.split('/').pop() ?? '');
  const extension = filename.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? '';
  return { kind, key, filename, type: IMAGE_TYPES[extension] ?? null, url };
}

// Via to12h, which settles a time with no am/pm. null for "TBA" and the like.
function clock(time: string | null | undefined): string | null {
  const value = to24h(to12h(time ?? undefined) ?? undefined);
  return value && /^\d{2}:\d{2}$/.test(value) ? value : null;
}
