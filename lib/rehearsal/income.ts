import { estimateCents, type RateCardInput } from './estimate.ts';

// Rehearsal income by month, for Money → Rehearsal Income. PURE (the loader lives in
// income-data.ts). Payments are off (sliding scale, by hand), so bookings carry
// no price: a session's value is the rate card's estimate for its length,
// worked out now from the current rate card.
//
//   any session                           estimateCents(minutes), repeating or not
//   band with a special rate              that rate, per session
//   paid through Square first             the price saved on the session
//   comped session or comped band         $0
//   free session (every 4th)              $0, counted ahead once booked
//   refunded                              $0 (counted as neither expected nor received)
//
// Per Chicago month of the session's start:
//   expected   confirmed sessions' value
//   received   sessions marked paid
//   owed       confirmed, started, still unpaid (past sessions only)
//   upcoming   confirmed, not started yet (part of expected)
//   pending    live requests' value, not yet confirmed (not in expected)
//   comped     confirmed sessions that count $0 because of a comp
//   free       confirmed sessions that are free after 3 paid ones

export interface IncomeSession {
  id: number;
  catalogueId: string;
  bandId: number;
  bandName: string;
  startsAt: Date;
  endsAt: Date;
  status: 'pending' | 'confirmed';
  paymentStatus: 'unpaid' | 'paid' | 'comped' | 'refunded' | 'free';
  willBeFree?: boolean; // unpaid, but free once the band pays for the ones before it
  paymentMethod: string;
  paymentProvider: string | null;
  seriesFreq: string | null;
  bandComped: boolean;
  savedCents?: number | null; // a session paid through Square: the price saved on it
  bandRateCents: number | null; // the band's special rate per session, overriding the rate card
  rateNotes: string; // private free text: how this band pays
  month: string; // "YYYY-MM", Chicago
}

export type SessionKind = 'charged' | 'comped' | 'refunded' | 'free';

export function sessionKind(s: Pick<IncomeSession, 'paymentStatus' | 'bandComped' | 'willBeFree'>): SessionKind {
  if (s.paymentStatus === 'refunded') return 'refunded';
  if (s.paymentStatus === 'comped' || s.bandComped) return 'comped';
  if (s.paymentStatus === 'free' || (s.willBeFree && s.paymentStatus === 'unpaid')) return 'free';
  return 'charged';
}

// What the session is worth before any comp: the band's special rate if it
// has one, otherwise the rate card for its length.
export function rateCardCents(s: Pick<IncomeSession, 'startsAt' | 'endsAt' | 'bandRateCents' | 'savedCents'>, rates: RateCardInput): number {
  if (s.savedCents != null) return s.savedCents;
  if (s.bandRateCents !== null) return s.bandRateCents;
  const minutes = Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60_000);
  return estimateCents(minutes, rates);
}

// What it's expected to bring in: the rate card, or $0 when comped/refunded/free.
export function sessionCents(s: Pick<IncomeSession, 'startsAt' | 'endsAt' | 'bandRateCents' | 'savedCents' | 'paymentStatus' | 'bandComped' | 'willBeFree'>, rates: RateCardInput): number {
  return sessionKind(s) === 'charged' ? rateCardCents(s, rates) : 0;
}

// The table's columns. Every number on the page is a tally over one of these,
// and a cell's panel lists exactly the sessions `inCell` lets through, so the
// two always agree.
export type Cell = 'sessions' | 'expected' | 'received' | 'owed' | 'upcoming' | 'comped' | 'free' | 'requests';
export const CELLS: Cell[] = ['sessions', 'expected', 'received', 'owed', 'upcoming', 'comped', 'free', 'requests'];

export const CELL_LABELS: Record<Cell, string> = {
  sessions: 'Sessions',
  expected: 'Expected',
  received: 'Received',
  owed: 'Still owed',
  upcoming: 'Coming up',
  comped: 'Comped',
  free: 'Free',
  requests: 'Requests',
};

export function inCell(s: IncomeSession, cell: Cell, now: Date): boolean {
  if (cell === 'requests') return s.status === 'pending';
  if (s.status !== 'confirmed') return false;
  const kind = sessionKind(s);
  switch (cell) {
    case 'sessions':
      return true;
    case 'comped':
      return kind === 'comped';
    case 'free':
      return kind === 'free';
    case 'expected':
      return kind === 'charged';
    case 'received':
      return kind === 'charged' && s.paymentStatus === 'paid';
    case 'owed':
      return kind === 'charged' && s.paymentStatus !== 'paid' && s.startsAt <= now;
    case 'upcoming':
      return kind === 'charged' && s.paymentStatus !== 'paid' && s.startsAt > now;
  }
}

export interface Tally {
  sessions: number; // confirmed
  expectedCents: number;
  receivedCents: number;
  owedCents: number;
  owedSessions: number;
  upcomingCents: number;
  pendingCents: number;
  pendingSessions: number;
  compedSessions: number;
  freeSessions: number;
}

export interface MonthIncome extends Tally {
  month: string;
}

export interface BandIncome extends Tally {
  bandId: number;
  bandName: string;
  bandComped: boolean;
  bandRateCents: number | null;
}

export function tally(sessions: IncomeSession[], rates: RateCardInput, now: Date): Tally {
  const t: Tally = {
    sessions: 0,
    expectedCents: 0,
    receivedCents: 0,
    owedCents: 0,
    owedSessions: 0,
    upcomingCents: 0,
    pendingCents: 0,
    pendingSessions: 0,
    compedSessions: 0,
    freeSessions: 0,
  };
  for (const s of sessions) {
    const cents = sessionCents(s, rates);
    if (inCell(s, 'requests', now)) {
      t.pendingSessions++;
      t.pendingCents += cents;
    }
    if (inCell(s, 'sessions', now)) t.sessions++;
    if (inCell(s, 'comped', now)) t.compedSessions++;
    if (inCell(s, 'free', now)) t.freeSessions++;
    if (inCell(s, 'expected', now)) t.expectedCents += cents;
    if (inCell(s, 'received', now)) t.receivedCents += cents;
    if (inCell(s, 'owed', now)) {
      t.owedCents += cents;
      t.owedSessions++;
    }
    if (inCell(s, 'upcoming', now)) t.upcomingCents += cents;
  }
  return t;
}

// One row per month in `months` (in that order), whether or not it has sessions.
// `sessions` should already exclude expired requests.
export function incomeByMonth(sessions: IncomeSession[], months: string[], rates: RateCardInput, now: Date): MonthIncome[] {
  return months.map((month) => ({ month, ...tally(sessions.filter((s) => s.month === month), rates, now) }));
}

// One row per band with any session, most owed first, then most expected.
export function incomeByBand(sessions: IncomeSession[], rates: RateCardInput, now: Date): BandIncome[] {
  const byBand = new Map<number, IncomeSession[]>();
  for (const s of sessions) byBand.set(s.bandId, [...(byBand.get(s.bandId) ?? []), s]);
  return [...byBand.values()]
    .map((list) => ({
      bandId: list[0].bandId,
      bandName: list[0].bandName,
      bandComped: list[0].bandComped,
      bandRateCents: list[0].bandRateCents,
      ...tally(list, rates, now),
    }))
    .sort((a, b) => b.owedCents - a.owedCents || b.expectedCents - a.expectedCents || a.bandName.localeCompare(b.bandName));
}

// "YYYY-MM" shifted by n months.
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export function monthRange(center: string, back: number, ahead: number): string[] {
  return Array.from({ length: back + ahead + 1 }, (_, i) => shiftMonth(center, i - back));
}
