// Operating actuals by budget line and month, for Money → Budget. PURE (the
// loader lives in actuals-data.ts). The lines are the operating lines of the
// 2027 budget sheet; gear and other expense-ledger spending is left out on
// purpose. Everything is integer cents.
//
// Shows count in the month of the show date, from each show's settlement,
// worked out by computeSettlementSummary so the figures match the settlement
// page:
//   door        totalIncome (Square + Venmo + cash + extra income lines)
//   cooler      beverage income (Venmo + cash)
//   payouts     bandPayout (what bands were actually paid)
//   sound       sound engineer fee
//   supplies    photos, door person, ads, snacks, beer, extra expense lines
//   fees        Square + Venmo fees
//   redirect    share of the house split sent elsewhere (e.g. charity)
// so net = door + cooler − payouts − sound − supplies − fees − redirect, which
// equals the settlement's venueNet.
//
// Rehearsals count in the Chicago month of the session: charged sessions that
// have been played (or were paid ahead), at the rate the Rehearsal Income page
// uses. Played-but-unpaid is in the actual, and reported apart as owed.
//
// Producing and Design (their Money pages) count the payments received in each month,
// Songhaus (Money → Songhaus) the donations recorded in each month, and Private
// events (Money → Private events) the income of each month's events.

import {
  computeSettlementSummary,
  isSavedSettlement,
  settlementValuesFromRow,
  type SettlementDbRow,
} from '../settlements.ts';

export type LineKey = 'door' | 'cooler' | 'rehearsal' | 'producing' | 'design' | 'songhaus' | 'privateEvents' | 'payouts' | 'sound' | 'supplies' | 'fees' | 'redirect';

export const INCOME_LINES: { key: LineKey; label: string }[] = [
  { key: 'door', label: 'Show door (gross)' },
  { key: 'cooler', label: 'Cooler / donations' },
  { key: 'rehearsal', label: 'Rehearsal rental' },
  { key: 'producing', label: 'Recording / producing' },
  { key: 'design', label: 'Design' },
  { key: 'songhaus', label: 'Songhaus donations' },
  { key: 'privateEvents', label: 'Private events' },
];

export const EXPENSE_LINES: { key: LineKey; label: string }[] = [
  { key: 'payouts', label: 'Band payouts' },
  { key: 'sound', label: 'Sound engineer' },
  { key: 'supplies', label: 'Show supplies' },
  { key: 'fees', label: 'Payment processing fees' },
  { key: 'redirect', label: 'Redirected (charity)' },
];

const INCOME_KEYS = new Set<LineKey>(INCOME_LINES.map((l) => l.key));

export type Lines = Record<LineKey, number>;

export function emptyLines(): Lines {
  return { door: 0, cooler: 0, rehearsal: 0, producing: 0, design: 0, songhaus: 0, privateEvents: 0, payouts: 0, sound: 0, supplies: 0, fees: 0, redirect: 0 };
}

export function sumLines(list: Lines[]): Lines {
  const out = emptyLines();
  for (const l of list) for (const k of Object.keys(out) as LineKey[]) out[k] += l[k];
  return out;
}

export function totalIncome(l: Lines): number {
  return INCOME_LINES.reduce((t, { key }) => t + l[key], 0);
}

export function totalExpenses(l: Lines): number {
  return EXPENSE_LINES.reduce((t, { key }) => t + l[key], 0);
}

export function net(l: Lines): number {
  return totalIncome(l) - totalExpenses(l);
}

export function isIncome(key: LineKey): boolean {
  return INCOME_KEYS.has(key);
}

const cents = (dollars: number) => Math.round(dollars * 100);

// The settlement fields this needs, in dollars (as settlements store them).
export interface SettledShow {
  date: string; // YYYY-MM-DD
  values: {
    expSquareFees: number;
    expVenmoFees: number;
    expSoundEngineer: number;
    expPhotos: number;
    expDoorPerson: number;
    expAdPrint: number;
    expAdOnline: number;
    expSnacks: number;
    expBeer: number;
    extraLineItems: { type: 'income' | 'expense'; amount: number }[];
  };
  summary: {
    totalIncome: number;
    venueAdditionalIncome: number;
    bandPayout: number;
    venueRedirect: number;
  };
}

export function showLines({ values: v, summary: s }: SettledShow): Lines {
  const extraExpense = v.extraLineItems.filter((i) => i.type === 'expense').reduce((t, i) => t + i.amount, 0);
  return {
    ...emptyLines(),
    door: cents(s.totalIncome),
    cooler: cents(s.venueAdditionalIncome),
    payouts: cents(s.bandPayout),
    sound: cents(v.expSoundEngineer),
    supplies: cents(v.expPhotos + v.expDoorPerson + v.expAdPrint + v.expAdOnline + v.expSnacks + v.expBeer + extraExpense),
    fees: cents(v.expSquareFees + v.expVenmoFees),
    redirect: cents(s.venueRedirect),
  };
}

// A rehearsal session reduced to what the actuals need.
export interface RehearsalActual {
  month: string; // YYYY-MM, Chicago
  cents: number; // its charged value (0 when comped)
  played: boolean; // started by now
  paid: boolean;
}

export interface MonthActuals {
  month: string; // YYYY-MM
  lines: Lines;
  shows: number; // settled shows (money on the settlement)
  settledLines: Lines; // the show lines of settled shows only, for per-show averages
  sessions: number; // charged rehearsal sessions counted
  owedCents: number; // played, not marked paid (inside lines.rehearsal)
}

function addInto(into: Lines, from: Lines) {
  for (const k of Object.keys(into) as LineKey[]) into[k] += from[k];
}

// A settlement with nothing entered yet is a show that hasn't been settled.
export function isSettled(l: Lines): boolean {
  return l.door > 0 || l.cooler > 0 || l.payouts > 0;
}

export interface SettlementWithShow extends SettlementDbRow {
  show_id: number;
  show_date: string; // YYYY-MM-DD
}

// The year's settlement rows as the shows actualsByMonth counts, plus which
// shows are settled. A row holding only paid flags is no settlement yet: without
// this a fixed band payout alone would make its show look settled. `overrides`
// and `pcts` are the per-band payout state by show id, index-aligned.
export function collectShows(
  rows: SettlementWithShow[],
  overrides: Map<number, (number | null)[]>,
  pcts: Map<number, (number | null)[]>,
  today: string,
): { shows: SettledShow[]; settledIds: Set<number> } {
  const shows: SettledShow[] = [];
  const settledIds = new Set<number>();
  for (const row of rows) {
    if (!isSavedSettlement(row)) continue;
    const id = Number(row.show_id);
    const values = settlementValuesFromRow(row);
    const o = overrides.get(id) ?? [];
    const summary = computeSettlementSummary(values, o.length, o, pcts.get(id) ?? []);
    const show: SettledShow = { date: row.show_date, values, summary };
    const settled = isSettled(showLines(show));
    if (settled) settledIds.add(id);
    // A future show's settlement may already hold the default sound fee; it
    // isn't an actual until the show is played.
    if (settled || row.show_date < today) shows.push(show);
  }
  return { shows, settledIds };
}

// One row per month of `year`, January to December. Every show passed in adds
// its lines (a played show's costs are real even before its door is entered);
// only settled ones add to the shows count. The loader passes played shows and
// any later show already settled.
export function actualsByMonth(
  year: number,
  shows: SettledShow[],
  sessions: RehearsalActual[],
  producingByMonth: number[] = [],
  songhausByMonth: number[] = [],
  designByMonth: number[] = [],
  privateEventsByMonth: number[] = [],
): MonthActuals[] {
  const months: MonthActuals[] = Array.from({ length: 12 }, (_, i) => ({
    month: `${year}-${String(i + 1).padStart(2, '0')}`,
    lines: emptyLines(),
    shows: 0,
    settledLines: emptyLines(),
    sessions: 0,
    owedCents: 0,
  }));
  const byMonth = new Map(months.map((m) => [m.month, m]));

  for (const show of shows) {
    const m = byMonth.get(show.date.slice(0, 7));
    if (!m) continue;
    const l = showLines(show);
    addInto(m.lines, l);
    if (isSettled(l)) {
      m.shows++;
      addInto(m.settledLines, l);
    }
  }

  for (const s of sessions) {
    const m = byMonth.get(s.month);
    if (!m || s.cents === 0) continue;
    if (!s.played && !s.paid) continue; // still to come: plan, not actual
    m.lines.rehearsal += s.cents;
    m.sessions++;
    if (!s.paid) m.owedCents += s.cents;
  }

  months.forEach((m, i) => {
    m.lines.producing = producingByMonth[i] ?? 0;
    m.lines.design = designByMonth[i] ?? 0;
    m.lines.songhaus = songhausByMonth[i] ?? 0;
    m.lines.privateEvents = privateEventsByMonth[i] ?? 0;
  });

  return months;
}

export function sumMonths(months: MonthActuals[]): Omit<MonthActuals, 'month'> {
  const total = { lines: emptyLines(), shows: 0, settledLines: emptyLines(), sessions: 0, owedCents: 0 };
  for (const m of months) {
    addInto(total.lines, m.lines);
    addInto(total.settledLines, m.settledLines);
    total.shows += m.shows;
    total.sessions += m.sessions;
    total.owedCents += m.owedCents;
  }
  return total;
}
