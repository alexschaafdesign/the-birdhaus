// Producing and Design (migrations 138, 142): types, labels and validation,
// PURE so client components and tests can import it. Queries live in ./data.ts.

// Work Alex does for other people, by kind. Both work the same way (projects,
// logged sessions, payments, Calendar sessions, a Budget line); a project
// belongs to one stream for good.
export const STREAMS = ['producing', 'design'] as const;
export type Stream = (typeof STREAMS)[number];

export const STREAM_INFO: Record<
  Stream,
  {
    label: string;
    href: string;
    about: string;
    client: string; // what the "artist" field is called
    titleHint: string;
    hasKinds: boolean; // recording / mixing / … checkboxes
    workNote: string;
    blockNote: string;
    bar: string; // the Calendar's colour for its sessions
  }
> = {
  producing: {
    label: 'Producing',
    href: '/admin/producing',
    about: 'Recording, producing and mixing for other artists.',
    client: 'Artist',
    titleHint: 'Optional, e.g. Debut EP',
    hasKinds: true,
    workNote: 'Tracking drums',
    blockNote: 'Drums day',
    bar: 'bg-spectrum-amber/20 border-spectrum-amber',
  },
  design: {
    label: 'Design',
    href: '/admin/design',
    about: 'Design work for clients.',
    client: 'Client',
    titleHint: 'Optional, e.g. Album art',
    hasKinds: false,
    workNote: 'First round',
    blockNote: 'Album art',
    bar: 'bg-spectrum-magenta/10 border-spectrum-magenta',
  },
};

export function isStream(v: unknown): v is Stream {
  return (STREAMS as readonly unknown[]).includes(v);
}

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
  stream: Stream;
  createdAt: Date;
}

// A project row as the list shows it: money and session totals added up.
// sessions / sessionMinutes / last / next are Calendar blocks (scheduling);
// workHours / billedCents / openWork / openCents are logged sessions (billing).
export interface ProjectSummary extends Project {
  paidCents: number;
  billedCents: number;
  workHours: number;
  openWork: number;
  openCents: number;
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
  sessions: number; // logged sessions this payment covers ("Mark paid")
}

// A logged session: time worked and what it's billed at. Outstanding until a
// payment covers it (paymentId).
export interface WorkInput {
  projectId: number;
  workedOn: string; // YYYY-MM-DD
  hours: number;
  amountCents: number;
  note: string;
}

export interface Work extends WorkInput {
  id: number;
  paymentId: number | null;
  paidOn: string | null;
}

export interface PayWorkInput {
  workIds: number[];
  receivedOn: string;
  method: Method;
  note: string;
}

export interface Session {
  id: number;
  start: Date;
  end: Date;
  note: string;
}

// What's still owed on a project: the agreed fee plus logged sessions, less
// what's been paid. Null when there's nothing to owe against (no fee and no
// sessions). Never negative (an overpayment owes nothing).
export function owedCents(p: { feeCents: number | null; paidCents: number; billedCents?: number }): number | null {
  const billed = p.billedCents ?? 0;
  if (p.feeCents === null && billed === 0) return null;
  return Math.max((p.feeCents ?? 0) + billed - p.paidCents, 0);
}

// The client page's schedule. Coming up = Calendar sessions that haven't ended,
// soonest first. Past = logged sessions (the hours billed), plus ended Calendar
// sessions on days with nothing logged, newest first. A day that's in both
// shows once: as logged, or under Coming up until its Calendar time ends.
// dayOf gives a session's local date.
export type PastSession = { key: string; day: string; session: Session | null; hours: number; note: string };

export function clientSchedule(
  sessions: Session[],
  work: Work[],
  now: Date,
  dayOf: (d: Date) => string,
): { upcoming: Session[]; past: PastSession[] } {
  const upcoming = sessions.filter((s) => s.end > now).sort((a, b) => a.start.getTime() - b.start.getTime());
  const upcomingDays = new Set(upcoming.map((s) => dayOf(s.start)));
  const loggedDays = new Set(work.map((w) => w.workedOn));
  const past: PastSession[] = [
    ...sessions
      .filter((s) => s.end <= now && !loggedDays.has(dayOf(s.start)))
      .map((s) => ({
        key: `c${s.id}`,
        day: dayOf(s.start),
        session: s,
        hours: (s.end.getTime() - s.start.getTime()) / 3_600_000,
        note: s.note,
      })),
    ...work
      .filter((w) => !upcomingDays.has(w.workedOn))
      .map((w) => ({ key: `w${w.id}`, day: w.workedOn, session: null, hours: w.hours, note: w.note })),
  ];
  const at = (p: PastSession) => p.session?.start.getTime() ?? 0;
  past.sort((a, b) => b.day.localeCompare(a.day) || at(b) - at(a));
  return { upcoming, past };
}

// "4 hr", "2.5 hr", "1.25 hr".
export function hoursLabel(h: number): string {
  return `${Number(h.toFixed(2))} hr`;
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
  if (!artist) return { ok: false, error: 'Who’s it for? Add a name.' };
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

export function validateWork(body: unknown, projectId: number): Result<WorkInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const workedOn = typeof b.workedOn === 'string' ? b.workedOn : '';
  if (!DATE.test(workedOn)) return { ok: false, error: 'Pick the day you worked.' };
  if (typeof b.hours !== 'number' || !Number.isFinite(b.hours) || b.hours <= 0 || b.hours > 100)
    return { ok: false, error: 'Hours must be a number, like 3 or 2.5.' };
  const hours = Math.round(b.hours * 100) / 100;
  if (hours <= 0) return { ok: false, error: 'Hours must be a number, like 3 or 2.5.' };
  if (typeof b.amountCents !== 'number' || !Number.isInteger(b.amountCents) || b.amountCents < 0 || b.amountCents > MAX_CENTS)
    return { ok: false, error: 'What’s owed must be a dollar amount.' };
  const note = text(b.note, 500);
  if (note === null) return { ok: false, error: 'The note is too long.' };
  return { ok: true, value: { projectId, workedOn, hours, amountCents: b.amountCents, note } };
}

export function validatePayWork(body: unknown): Result<PayWorkInput> {
  const b = (body ?? {}) as Record<string, unknown>;
  const ids = Array.isArray(b.workIds) ? b.workIds : [];
  if (ids.length === 0 || ids.length > 200 || !ids.every((n) => typeof n === 'number' && Number.isInteger(n) && n > 0))
    return { ok: false, error: 'Pick the sessions this pays for.' };
  const receivedOn = typeof b.receivedOn === 'string' ? b.receivedOn : '';
  if (!DATE.test(receivedOn)) return { ok: false, error: 'Pick the date it came in.' };
  const method = (b.method ?? '') as Method;
  if (method !== '' && !(METHODS as readonly string[]).includes(method)) return { ok: false, error: 'Unknown payment method.' };
  const note = text(b.note, 500);
  if (note === null) return { ok: false, error: 'The note is too long.' };
  return { ok: true, value: { workIds: [...new Set(ids as number[])], receivedOn, method, note } };
}

export function parseHours(raw: string): number | null {
  const t = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n <= 100 ? n : null;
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
