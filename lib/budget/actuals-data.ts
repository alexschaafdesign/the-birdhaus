import { sql } from '../db';
import { computeSettlementSummary, settlementValuesFromRow, SETTLEMENT_COLUMNS, type SettlementDbRow } from '../settlements';
import { getRehearsalSettings } from '../rehearsal/settings';
import { incomeSessions } from '../rehearsal/income-data';
import { sessionCents } from '../rehearsal/income';
import { paymentsByMonth } from '../producing/data';
import { songhausByMonth } from '../songhaus/data';
import { privateEventsByMonth } from '../private-events/data';
import { actualsByMonth, isSettled, showLines, type MonthActuals, type RehearsalActual, type SettledShow } from './actuals';

// Loads Money → Budget's actuals (lib/budget/actuals.ts) for one year: every
// settlement on a show dated in the year, and the year's rehearsal sessions.

export interface UnsettledShow {
  id: number;
  date: string;
  title: string;
}

export interface YearActuals {
  months: MonthActuals[];
  // Shows already played this year with no money on their settlement yet, so
  // the page can say the actuals are short.
  unsettled: UnsettledShow[];
}

interface Row extends SettlementDbRow {
  show_id: number;
  show_date: string;
}

export async function loadYearActuals(year: number, today: string, now: Date): Promise<YearActuals> {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;

  const [settRows, bandRows, pastShows, settings, sessions, producing, songhaus, design, privateEvents] = await Promise.all([
    sql<Row[]>`
      select ${sql(SETTLEMENT_COLUMNS.map((c) => `s.${c}`))}, sh.date::text as show_date
      from settlements s
      join shows sh on sh.id = s.show_id
      where sh.date >= ${start} and sh.date <= ${end}
    `,
    // Per-band payout state, index-aligned per show (mirrors the year and
    // settlements-summary routes), so payouts match each settlement page.
    sql<{ show_id: string; payout_override: string | null; payout_pct: string | null }[]>`
      select sb.show_id, sb.payout_override, sb.payout_pct
      from show_bands sb
      join shows sh on sh.id = sb.show_id
      where sh.date >= ${start} and sh.date <= ${end} and not sb.excluded
    `,
    sql<{ id: number; date: string; title: string }[]>`
      select sh.id::int as id, sh.date::text as date, sh.title
      from shows sh
      where sh.date >= ${start} and sh.date <= ${end} and sh.date < ${today}
        and sh.status = 'scheduled'
      order by sh.date
    `,
    getRehearsalSettings(),
    incomeSessions(`${year}-01`, `${year}-12`),
    paymentsByMonth('producing', year),
    songhausByMonth(year),
    paymentsByMonth('design', year),
    privateEventsByMonth(year),
  ]);

  const overrides = new Map<number, (number | null)[]>();
  const pcts = new Map<number, (number | null)[]>();
  for (const b of bandRows) {
    const id = Number(b.show_id);
    overrides.set(id, [...(overrides.get(id) ?? []), b.payout_override === null ? null : Number(b.payout_override)]);
    pcts.set(id, [...(pcts.get(id) ?? []), b.payout_pct === null ? null : Number(b.payout_pct)]);
  }

  const shows: SettledShow[] = [];
  const settledIds = new Set<number>();
  for (const row of settRows) {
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

  const rehearsals: RehearsalActual[] = sessions
    .filter((s) => s.status === 'confirmed')
    .map((s) => ({
      month: s.month,
      cents: sessionCents(s, settings),
      played: s.startsAt <= now,
      paid: s.paymentStatus === 'paid',
    }));

  return {
    months: actualsByMonth(year, shows, rehearsals, producing, songhaus, design, privateEvents),
    unsettled: pastShows.filter((s) => !settledIds.has(s.id)),
  };
}
