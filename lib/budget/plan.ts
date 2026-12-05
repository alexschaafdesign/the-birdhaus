// The operating plan for a year, for Money → Budget. PURE (the loader lives in
// plan-data.ts). Driver-based, as on the 2027 budget sheet: each month's lines
// are per-show and per-session averages times that month's planned counts.
//
//   door        shows × avg door
//   cooler      shows × avg cooler
//   rehearsal   sessions × session rate
//   producing   that month's planned amount (lumpy, so typed per month)
//   payouts     shows × split% of (avg door − house cut)   (the door deal)
//   sound       shows × sound fee
//   supplies    shows × supplies per show
//   fees        fee% of (door + cooler)                     (cash pays none, so a blended rate)
//   redirect    not planned
//
// Money is integer cents throughout, like lib/budget/actuals.ts.

import { emptyLines, isIncome, type LineKey, type Lines } from './actuals.ts';

export interface Plan {
  year: number;
  avgDoorCents: number;
  avgCoolerCents: number;
  houseCutCents: number;
  artistSplitPct: number;
  soundCents: number;
  suppliesCents: number;
  feePct: number;
  sessionCents: number;
  showsByMonth: number[]; // 12, Jan..Dec
  sessionsByMonth: number[]; // 12
  producingByMonth: number[]; // 12, cents
  notes: string;
}

export function blankPlan(year: number): Plan {
  return {
    year,
    avgDoorCents: 0,
    avgCoolerCents: 0,
    houseCutCents: 10000,
    artistSplitPct: 75,
    soundCents: 12500,
    suppliesCents: 0,
    feePct: 0,
    sessionCents: 0,
    showsByMonth: Array(12).fill(0),
    sessionsByMonth: Array(12).fill(0),
    producingByMonth: Array(12).fill(0),
    notes: '',
  };
}

// What a band pool gets from one average show under the door deal.
export function payoutPerShowCents(p: Pick<Plan, 'avgDoorCents' | 'houseCutCents' | 'artistSplitPct'>): number {
  return Math.round(Math.max(p.avgDoorCents - p.houseCutCents, 0) * (p.artistSplitPct / 100));
}

export function planMonth(p: Plan, monthIndex: number): Lines {
  const shows = p.showsByMonth[monthIndex] ?? 0;
  const sessions = p.sessionsByMonth[monthIndex] ?? 0;
  const door = shows * p.avgDoorCents;
  const cooler = shows * p.avgCoolerCents;
  return {
    ...emptyLines(),
    door,
    cooler,
    rehearsal: sessions * p.sessionCents,
    producing: p.producingByMonth[monthIndex] ?? 0,
    payouts: shows * payoutPerShowCents(p),
    sound: shows * p.soundCents,
    supplies: shows * p.suppliesCents,
    fees: Math.round((door + cooler) * (p.feePct / 100)),
  };
}

export function planByMonth(p: Plan): Lines[] {
  return Array.from({ length: 12 }, (_, i) => planMonth(p, i));
}

// Actual against plan, signed so that positive is better: more income than
// planned, or less spent.
export function variance(key: LineKey, budget: number, actual: number): number {
  return isIncome(key) ? actual - budget : budget - actual;
}

// How many months of `year` count as "so far" on `today` (YYYY-MM-DD): all 12
// for a past year, none for a future one, through the current month otherwise.
export function monthsSoFar(year: number, today: string): number {
  const y = Number(today.slice(0, 4));
  if (year < y) return 12;
  if (year > y) return 0;
  return Number(today.slice(5, 7));
}

// ── Validation (the API's 400s) ─────────────────────────────────────────────

const MAX_CENTS = 10_000_000; // $100k per show/session is plenty

function cents(v: unknown, name: string): number | string {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > MAX_CENTS) return `${name} must be a dollar amount.`;
  return v;
}

function pct(v: unknown, name: string): number | string {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) return `${name} must be between 0 and 100.`;
  return Math.round(v * 100) / 100;
}

function centsByMonth(v: unknown, name: string): number[] | string {
  if (!Array.isArray(v) || v.length !== 12) return `${name} needs an amount for each month.`;
  if (!v.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_CENTS)) return `${name} must be dollar amounts.`;
  return v as number[];
}

function counts(v: unknown, name: string): number[] | string {
  if (!Array.isArray(v) || v.length !== 12) return `${name} needs a number for each month.`;
  if (!v.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100)) return `${name} must be whole numbers, 0–100.`;
  return v as number[];
}

export function validatePlan(body: unknown): { ok: true; value: Plan } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Nothing to save.' };
  const b = body as Record<string, unknown>;
  if (typeof b.year !== 'number' || !Number.isInteger(b.year) || b.year < 2020 || b.year > 2100) return { ok: false, error: 'Bad year.' };
  const notes = b.notes === undefined || b.notes === null ? '' : b.notes;
  if (typeof notes !== 'string') return { ok: false, error: 'Notes must be text.' };
  if (notes.length > 4000) return { ok: false, error: 'Notes are too long.' };

  const fields = {
    avgDoorCents: cents(b.avgDoorCents, 'Average door'),
    avgCoolerCents: cents(b.avgCoolerCents, 'Average cooler'),
    houseCutCents: cents(b.houseCutCents, 'House cut'),
    artistSplitPct: pct(b.artistSplitPct, 'Artist split'),
    soundCents: cents(b.soundCents, 'Sound engineer'),
    suppliesCents: cents(b.suppliesCents, 'Supplies'),
    feePct: pct(b.feePct, 'Processing fees'),
    sessionCents: cents(b.sessionCents, 'Session rate'),
    showsByMonth: counts(b.showsByMonth, 'Shows'),
    sessionsByMonth: counts(b.sessionsByMonth, 'Rehearsal sessions'),
    producingByMonth: b.producingByMonth === undefined ? Array(12).fill(0) : centsByMonth(b.producingByMonth, 'Producing'),
  };
  for (const v of Object.values(fields)) if (typeof v === 'string') return { ok: false, error: v };

  return { ok: true, value: { year: b.year, notes, ...(fields as Omit<Plan, 'year' | 'notes'>) } };
}
