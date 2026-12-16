// Songhaus income (migration 140): donations from each Songhaus event, e.g.
// "SAD-006, $120". PURE, for client components and tests; queries live in
// ./data.ts. The label is free text: Songhaus mints SAD numbers, this only
// records the money.

export interface SonghausInput {
  receivedOn: string; // YYYY-MM-DD
  label: string;
  amountCents: number;
  note: string;
}

export interface SonghausEntry extends SonghausInput {
  id: number;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validateSonghaus(body: unknown): Result<SonghausInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const receivedOn = typeof b.receivedOn === 'string' ? b.receivedOn : '';
  if (!DATE.test(receivedOn)) return { ok: false, error: 'Pick the date.' };
  const label = typeof b.label === 'string' ? b.label.trim() : '';
  if (!label) return { ok: false, error: 'Which event? Add a name, like SAD-006.' };
  if (label.length > 100) return { ok: false, error: 'The event name is too long.' };
  if (typeof b.amountCents !== 'number' || !Number.isInteger(b.amountCents) || b.amountCents < 1 || b.amountCents > 100_000_000)
    return { ok: false, error: 'The amount must be a dollar amount over $0.' };
  const note = b.note === undefined || b.note === null ? '' : b.note;
  if (typeof note !== 'string' || note.trim().length > 500) return { ok: false, error: 'The note is too long.' };
  return { ok: true, value: { receivedOn, label, amountCents: b.amountCents, note: note.trim() } };
}

// The next Song-a-day label after the latest one: "SAD-006" → "SAD-007",
// "SAD006" → "SAD007". Empty when the latest isn't a SAD number.
export function nextLabel(latest: string | undefined): string {
  const m = latest?.trim().match(/^(SAD-?)(\d+)$/i);
  if (!m) return '';
  return `${m[1].toUpperCase()}${String(Number(m[2]) + 1).padStart(m[2].length, '0')}`;
}
