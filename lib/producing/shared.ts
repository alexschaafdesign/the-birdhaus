// Producing (migration 138): types, labels and validation, PURE so client
// components and tests can import it. Queries live in ./data.ts.

export const KINDS = ['recording', 'producing', 'mixing', 'mastering'] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABELS: Record<Kind, string> = {
  recording: 'Recording',
  producing: 'Producing',
  mixing: 'Mixing',
  mastering: 'Mastering',
};

export const METHODS = ['venmo', 'cash', 'check', 'square', 'other'] as const;
export type Method = (typeof METHODS)[number] | '';
export const METHOD_LABELS: Record<(typeof METHODS)[number], string> = {
  venmo: 'Venmo',
  cash: 'Cash',
  check: 'Check',
  square: 'Square',
  other: 'Other',
};

export type ProjectStatus = 'active' | 'done';

export interface ProjectInput {
  artist: string;
  title: string;
  kinds: Kind[];
  feeCents: number | null; // agreed total; null = open / by the hour
  status: ProjectStatus;
  notes: string;
}

export interface Project extends ProjectInput {
  id: number;
  createdAt: Date;
}

// A project row as the list shows it: money and session totals added up.
export interface ProjectSummary extends Project {
  paidCents: number;
  payments: number;
  sessions: number;
  sessionMinutes: number;
  lastSession: Date | null;
  nextSession: Date | null;
}

export interface PaymentInput {
  projectId: number;
  receivedOn: string; // YYYY-MM-DD
  amountCents: number;
  method: Method;
  note: string;
}

export interface Payment extends PaymentInput {
  id: number;
}

export interface Session {
  id: number;
  start: Date;
  end: Date;
  note: string;
}

// What's still owed on a project: the agreed fee less what's been paid. Null
// when there's no agreed fee. Never negative (an overpayment owes nothing).
export function owedCents(p: Pick<ProjectSummary, 'feeCents' | 'paidCents'>): number | null {
  return p.feeCents === null ? null : Math.max(p.feeCents - p.paidCents, 0);
}

export function kindsLabel(kinds: Kind[]): string {
  return kinds.map((k) => KIND_LABELS[k]).join(', ');
}

export function projectLabel(p: Pick<Project, 'artist' | 'title'>): string {
  return p.title ? `${p.artist} · ${p.title}` : p.artist;
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CENTS = 100_000_000;

function text(v: unknown, max: number): string | null {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' && v.trim().length <= max ? v.trim() : null;
}

export function validateProject(body: unknown): Result<ProjectInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const artist = text(b.artist, 200);
  if (!artist) return { ok: false, error: 'Who’s it for? Add the artist.' };
  const title = text(b.title, 200);
  if (title === null) return { ok: false, error: 'The project name is too long.' };
  const notes = text(b.notes, 5000);
  if (notes === null) return { ok: false, error: 'Notes are too long.' };
  const kinds = Array.isArray(b.kinds) ? b.kinds : [];
  if (!kinds.every((k): k is Kind => (KINDS as readonly unknown[]).includes(k))) return { ok: false, error: 'Unknown kind of work.' };
  let feeCents: number | null = null;
  if (b.feeCents !== null && b.feeCents !== undefined && b.feeCents !== '') {
    if (typeof b.feeCents !== 'number' || !Number.isInteger(b.feeCents) || b.feeCents < 0 || b.feeCents > MAX_CENTS)
      return { ok: false, error: 'The fee must be a dollar amount.' };
    feeCents = b.feeCents;
  }
  const status: ProjectStatus = b.status === 'done' ? 'done' : 'active';
  return { ok: true, value: { artist, title, kinds: KINDS.filter((k) => kinds.includes(k)), feeCents, status, notes } };
}

export function validatePayment(body: unknown, projectId: number): Result<PaymentInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const receivedOn = typeof b.receivedOn === 'string' ? b.receivedOn : '';
  if (!DATE.test(receivedOn)) return { ok: false, error: 'Pick the date it came in.' };
  if (typeof b.amountCents !== 'number' || !Number.isInteger(b.amountCents) || b.amountCents < 1 || b.amountCents > MAX_CENTS)
    return { ok: false, error: 'The amount must be a dollar amount over $0.' };
  const method = (b.method ?? '') as Method;
  if (method !== '' && !(METHODS as readonly string[]).includes(method)) return { ok: false, error: 'Unknown payment method.' };
  const note = text(b.note, 500);
  if (note === null) return { ok: false, error: 'The note is too long.' };
  return { ok: true, value: { projectId, receivedOn, amountCents: b.amountCents, method, note } };
}

// "$1,250" or "$62.50", for display. Dollars typed in forms go through parseDollars.
export function money(cents: number): string {
  const whole = cents % 100 === 0;
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

export function parseDollars(raw: string): number | null {
  const t = raw.trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
