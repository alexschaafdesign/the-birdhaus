import { estimateCents, type RateCardInput } from './estimate.ts';

// Rehearsal income by month, for Money → Rehearsal Income. PURE (the loader lives in
// income-data.ts). Payments are off (sliding scale, by hand), so bookings carry
// no price: a session's value is the rate card's estimate for its length,
// worked out now from the current rate card.
//
//   one-off / every other week / monthly  estimateCents(minutes)
//   weekly series                         3/4 of that ("4 for the price of 3")
//   comped session or comped band         $0
//   refunded                              $0 (counted as neither expected nor received)
//
// Per Chicago month of the session's start:
//   expected   confirmed sessions' value
//   received   sessions marked paid
//   owed       confirmed, started, still unpaid (past sessions only)
//   upcoming   confirmed, not started yet (part of expected)
//   pending    live requests' value, not yet confirmed (not in expected)
//   comped     confirmed sessions that count $0 because of a comp

export interface IncomeSession {
  id: number;
  catalogueId: string;
  bandId: number;
  bandName: string;
  startsAt: Date;
  endsAt: Date;
  status: 'pending' | 'confirmed';
  paymentStatus: 'unpaid' | 'paid' | 'comped' | 'refunded';
  paymentMethod: string;
  paymentProvider: string | null;
  seriesFreq: string | null;
  bandComped: boolean;
  month: string; // "YYYY-MM", Chicago
}

export type SessionKind = 'charged' | 'comped' | 'refunded';

export function sessionKind(s: Pick<IncomeSession, 'paymentStatus' | 'bandComped'>): SessionKind {
  if (s.paymentStatus === 'refunded') return 'refunded';
  if (s.paymentStatus === 'comped' || s.bandComped) return 'comped';
  return 'charged';
}

// What the session is worth at the rate card, before any comp.
export function rateCardCents(s: Pick<IncomeSession, 'startsAt' | 'endsAt' | 'seriesFreq'>, rates: RateCardInput): number {
  const minutes = Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60_000);
  const one = estimateCents(minutes, rates);
  return s.seriesFreq === 'weekly' ? Math.round((one * 3) / 4) : one;
}

// What it's expected to bring in: the rate card, or $0 when comped/refunded.
export function sessionCents(s: Pick<IncomeSession, 'startsAt' | 'endsAt' | 'seriesFreq' | 'paymentStatus' | 'bandComped'>, rates: RateCardInput): number {
  return sessionKind(s) === 'charged' ? rateCardCents(s, rates) : 0;
}

export interface MonthIncome {
  month: string;
  sessions: number; // confirmed
  expectedCents: number;
  receivedCents: number;
  owedCents: number;
  owedSessions: number;
  upcomingCents: number;
  pendingCents: number;
  pendingSessions: number;
  compedSessions: number;
}

function empty(month: string): MonthIncome {
  return {
    month,
    sessions: 0,
    expectedCents: 0,
    receivedCents: 0,
    owedCents: 0,
    owedSessions: 0,
    upcomingCents: 0,
    pendingCents: 0,
    pendingSessions: 0,
    compedSessions: 0,
  };
}

// One row per month in `months` (in that order), whether or not it has sessions.
// `sessions` should already exclude expired requests.
export function incomeByMonth(sessions: IncomeSession[], months: string[], rates: RateCardInput, now: Date): MonthIncome[] {
  const rows = new Map(months.map((m) => [m, empty(m)]));
  for (const s of sessions) {
    const row = rows.get(s.month);
    if (!row) continue;
    const cents = sessionCents(s, rates);
    if (s.status === 'pending') {
      row.pendingSessions++;
      row.pendingCents += cents;
      continue;
    }
    row.sessions++;
    const kind = sessionKind(s);
    if (kind === 'comped') row.compedSessions++;
    if (kind !== 'charged') continue;
    row.expectedCents += cents;
    if (s.paymentStatus === 'paid') row.receivedCents += cents;
    else if (s.startsAt <= now) {
      row.owedCents += cents;
      row.owedSessions++;
    } else row.upcomingCents += cents;
  }
  return months.map((m) => rows.get(m)!);
}

// "YYYY-MM" shifted by n months.
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

export function monthRange(center: string, back: number, ahead: number): string[] {
  return Array.from({ length: back + ahead + 1 }, (_, i) => shiftMonth(center, i - back));
}
