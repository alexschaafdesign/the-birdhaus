// Private events (migration 148): what each private event brought in, e.g.
// "Holiday party, $600". PURE, for client components and tests; queries live
// in ./data.ts.

export interface PrivateEventInput {
  eventOn: string; // YYYY-MM-DD
  name: string;
  amountCents: number;
  note: string;
}

export interface PrivateEvent extends PrivateEventInput {
  id: number;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

// A real calendar date, so "2026-02-30" is a 400 and not a database error.
function isDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function validatePrivateEvent(body: unknown): Result<PrivateEventInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const eventOn = typeof b.eventOn === 'string' ? b.eventOn : '';
  if (!isDate(eventOn)) return { ok: false, error: 'Pick the date.' };
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  if (!name) return { ok: false, error: 'Which event? Add a name.' };
  if (name.length > 100) return { ok: false, error: 'The event name is too long.' };
  if (typeof b.amountCents !== 'number' || !Number.isInteger(b.amountCents) || b.amountCents < 1 || b.amountCents > 100_000_000)
    return { ok: false, error: 'The income must be a dollar amount over $0.' };
  const note = b.note === undefined || b.note === null ? '' : b.note;
  if (typeof note !== 'string' || note.trim().length > 500) return { ok: false, error: 'The note is too long.' };
  return { ok: true, value: { eventOn, name, amountCents: b.amountCents, note: note.trim() } };
}
