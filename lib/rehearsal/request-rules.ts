// Request and cancellation rules for the band booking page. PURE (no DB) so
// they run under `npm test`; lib/rehearsal/requests.ts does the writes.

import type { SeriesRule } from './series.ts';
import { MAX_OCCURRENCES, occurrenceStarts } from './series.ts';

export type PaymentMethod = 'venmo' | 'square' | 'cash';

// A tour: someone comes to see the basement before booking. Free, one-off,
// always this long from the booking page, no gear or payment.
export type BookingKind = 'rehearsal' | 'tour';
export const TOUR_MINUTES = 30;

// A request is a list of items: a start time + length, once or repeating.
export const MAX_ITEMS_PER_REQUEST = 12;
export const MAX_SESSIONS_PER_REQUEST = 60;
const MAX_NOTE = 2000;
const MAX_GEAR_NOTES = 500;

export interface RequestRulesSettings {
  gearOptions: string[];
  allowedLengths: number[]; // minutes
  squareEnabled: boolean;
  cashEnabled: boolean;
}

export interface RequestItem {
  start: Date; // the start picked; a repeat's first session
  minutes: number; // length, the same for every session of a repeat
  repeat: SeriesRule | null;
}

export interface ParsedRequest {
  kind: BookingKind;
  items: RequestItem[];
  note: string;
  gearNeeded: string[];
  gearNotes: string;
  paymentMethod: PaymentMethod;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

// The payment methods a band may pick right now. Venmo always; card and cash
// once switched on in Settings (Phases 6b/6c).
export function paymentMethodsOffered(s: Pick<RequestRulesSettings, 'squareEnabled' | 'cashEnabled'>): PaymentMethod[] {
  return ['venmo', ...(s.squareEnabled ? (['square'] as const) : []), ...(s.cashEnabled ? (['cash'] as const) : [])];
}

function parseRepeat(raw: unknown, start: Date): Result<SeriesRule | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  const r = raw as Record<string, unknown>;
  if (r.freq !== 'weekly' && r.freq !== 'biweekly' && r.freq !== 'monthly_nth') {
    return { ok: false, error: 'Pick how often to repeat.' };
  }
  const hasUntil = typeof r.until === 'string' && r.until !== '';
  const hasCount = r.count !== undefined && r.count !== null && r.count !== '';
  if (hasUntil && hasCount) return { ok: false, error: 'Say when the repeat ends: a date or a number of sessions.' };
  // Neither: open-ended, until the band or Alex ends it.
  if (!hasUntil && !hasCount) return { ok: true, value: { freq: r.freq } };
  if (hasUntil) {
    const until = r.until as string;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || Number.isNaN(Date.parse(until))) {
      return { ok: false, error: 'That end date isn’t valid.' };
    }
    if (new Date(`${until}T23:59:59Z`).getTime() < start.getTime()) {
      return { ok: false, error: 'The end date is before the first session.' };
    }
    return { ok: true, value: { freq: r.freq, until } };
  }
  const count = Number(r.count);
  if (!Number.isInteger(count) || count < 2 || count > MAX_OCCURRENCES) {
    return { ok: false, error: `Repeat between 2 and ${MAX_OCCURRENCES} sessions.` };
  }
  return { ok: true, value: { freq: r.freq, count } };
}

// A tour request: { kind: 'tour', items: [{ start, minutes: 30 }], note }.
// Exactly one session, never repeating. Gear and payment are dropped.
function parseTour(b: Record<string, unknown>): Result<ParsedRequest> {
  if (!Array.isArray(b.items) || b.items.length !== 1) return { ok: false, error: 'Pick one time for your tour.' };
  const it = (b.items[0] ?? {}) as Record<string, unknown>;
  const start = typeof it.start === 'string' ? new Date(it.start) : null;
  if (!start || Number.isNaN(start.getTime())) return { ok: false, error: "That time isn't valid — reload and try again." };
  if (it.minutes !== TOUR_MINUTES) return { ok: false, error: `Tours are ${TOUR_MINUTES} minutes.` };
  if (it.repeat !== undefined && it.repeat !== null) return { ok: false, error: 'A tour is a one-off — it can’t repeat.' };
  const note = typeof b.note === 'string' ? b.note.trim() : '';
  if (note.length > MAX_NOTE) return { ok: false, error: `Your note is too long (max ${MAX_NOTE} characters).` };
  return {
    ok: true,
    value: {
      kind: 'tour',
      items: [{ start, minutes: TOUR_MINUTES, repeat: null }],
      note,
      gearNeeded: [],
      gearNotes: '',
      paymentMethod: 'venmo', // the column's default; a tour is never charged
    },
  };
}

// Shape-checks a request body: { items: [{ start, minutes, repeat? }], note, gearNeeded,
// gearNotes, paymentMethod }, or a tour (parseTour). Whether blocks are open is checked separately
// (planRequest against a fresh availability computation).
export function parseRequestBody(body: unknown, s: RequestRulesSettings): Result<ParsedRequest> {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Something went wrong — reload and try again.' };
  const b = body as Record<string, unknown>;
  if (b.kind === 'tour') return parseTour(b);
  if (b.kind !== undefined && b.kind !== 'rehearsal') return { ok: false, error: 'Something went wrong — reload and try again.' };

  if (!Array.isArray(b.items) || b.items.length === 0) return { ok: false, error: 'Pick at least one open time.' };
  if (b.items.length > MAX_ITEMS_PER_REQUEST) {
    return { ok: false, error: `That's a lot — send at most ${MAX_ITEMS_PER_REQUEST} picks at a time.` };
  }
  const items: RequestItem[] = [];
  const seen = new Set<number>();
  for (const raw of b.items as unknown[]) {
    const it = (raw ?? {}) as Record<string, unknown>;
    const d = typeof it.start === 'string' ? new Date(it.start) : null;
    if (!d || Number.isNaN(d.getTime())) return { ok: false, error: "One of those times isn't valid — reload and try again." };
    if (typeof it.minutes !== 'number' || !s.allowedLengths.includes(it.minutes)) {
      return { ok: false, error: 'Pick how long for each time.' };
    }
    if (seen.has(d.getTime())) continue;
    seen.add(d.getTime());
    const repeat = parseRepeat(it.repeat, d);
    if (!repeat.ok) return repeat;
    items.push({ start: d, minutes: it.minutes, repeat: repeat.value });
  }
  items.sort((x, y) => x.start.getTime() - y.start.getTime());

  const note = typeof b.note === 'string' ? b.note.trim() : '';
  if (note.length > MAX_NOTE) return { ok: false, error: `Your note is too long (max ${MAX_NOTE} characters).` };

  const byKey = new Map(s.gearOptions.map((o) => [o.toLowerCase(), o]));
  const gearNeeded: string[] = [];
  const pickedGear = b.gearNeeded ?? [];
  if (!Array.isArray(pickedGear)) return { ok: false, error: 'Gear needed must be a list.' };
  for (const item of pickedGear) {
    const label = typeof item === 'string' ? byKey.get(item.trim().toLowerCase()) : undefined;
    if (!label) return { ok: false, error: 'That gear option isn’t on the list any more — reload and try again.' };
    if (!gearNeeded.includes(label)) gearNeeded.push(label);
  }
  const gearNotes = typeof b.gearNotes === 'string' ? b.gearNotes.trim() : '';
  if (gearNotes.length > MAX_GEAR_NOTES) {
    return { ok: false, error: `Gear notes are too long (max ${MAX_GEAR_NOTES} characters).` };
  }

  const method = b.paymentMethod ?? 'venmo';
  if (typeof method !== 'string' || !paymentMethodsOffered(s).includes(method as PaymentMethod)) {
    return { ok: false, error: 'Pick a payment method.' };
  }

  return { ok: true, value: { kind: 'rehearsal', items, note, gearNeeded, gearNotes, paymentMethod: method as PaymentMethod } };
}

// --- planning: items -> sessions --------------------------------------------

export interface PlannedSession {
  start: Date;
  end: Date;
  item: number; // index into items
  repeat: boolean;
}

export interface Plan {
  sessions: PlannedSession[];
  // Dates inside the window that aren't open: never booked.
  skipped: Array<{ start: Date; item: number; why: 'unavailable' }>;
  // Per item: dates past the booking window. Not requested now; once the
  // series is approved, the daily run books them as they come into range.
  later: number[];
  closed: number[]; // items whose own first session isn't open (refused)
}

// Expands items into the sessions to book now. A single pick, or a repeat's
// first session, must be open; a repeat's other dates inside the window are
// booked when open and otherwise skipped; dates past the window are counted
// as `later` (the daily run books them after approval). Picks in one request
// can't overlap each other (or sit inside the turnover buffer): an exact
// repeat of an earlier session books once, anything else clashing is skipped
// (or, for a first session, refused). PURE: the booking page previews with
// it and the server books with it.
export function planRequest(
  items: RequestItem[],
  isOpen: (start: Date, minutes: number) => boolean,
  windowEnd: Date,
  bufferMinutes = 0,
): Plan {
  const plan: Plan = { sessions: [], skipped: [], later: items.map(() => 0), closed: [] };
  const buf = bufferMinutes * 60_000;
  const clash = (start: Date, end: Date) =>
    plan.sessions.find((x) => start.getTime() < x.end.getTime() + buf && x.start.getTime() < end.getTime() + buf);
  items.forEach((it, i) => {
    const len = it.minutes * 60_000;
    const firstEnd = new Date(it.start.getTime() + len);
    const firstClash = clash(it.start, firstEnd);
    if (!isOpen(it.start, it.minutes) || (firstClash && firstClash.start.getTime() !== it.start.getTime())) {
      plan.closed.push(i);
      return;
    }
    const starts = it.repeat ? occurrenceStarts(it.start, it.repeat) : [it.start];
    for (const s of starts) {
      const end = new Date(s.getTime() + len);
      const c = clash(s, end);
      if (c && c.start.getTime() === s.getTime()) continue; // same session twice: book once
      if (s.getTime() >= windowEnd.getTime()) {
        plan.later[i] += 1;
        continue;
      }
      if (!c && isOpen(s, it.minutes)) {
        plan.sessions.push({ start: s, end, item: i, repeat: Boolean(it.repeat) });
      } else {
        plan.skipped.push({ start: s, item: i, why: 'unavailable' });
      }
    }
  });
  plan.sessions.sort((a, b) => a.start.getTime() - b.start.getTime());
  return plan;
}

// A band can cancel its own pending or confirmed booking until
// cancel_cutoff_hours before it starts. After that the page says to contact Alex.
// A tour costs nothing, so it can be cancelled right up to its start.
export function canBandCancel(
  b: { status: string; startsAt: Date; kind?: BookingKind },
  now: Date,
  cancelCutoffHours: number,
): boolean {
  if (b.status !== 'pending' && b.status !== 'confirmed') return false;
  if (b.kind === 'tour') return b.startsAt > now;
  return b.startsAt.getTime() - now.getTime() >= cancelCutoffHours * 3_600_000;
}
