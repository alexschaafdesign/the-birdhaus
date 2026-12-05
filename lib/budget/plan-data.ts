import { sql } from '../db';
import { TIME_ZONE } from '../rehearsal/availability';
import { blankPlan, type Plan } from './plan';

// Loads and saves Money → Budget's plans (the budgets table, migration 137).

interface Row {
  year: number;
  avg_door_cents: number;
  avg_cooler_cents: number;
  house_cut_cents: number;
  artist_split_pct: number;
  sound_cents: number;
  supplies_cents: number;
  fee_pct: number;
  session_cents: number;
  shows_by_month: number[];
  sessions_by_month: number[];
  producing_by_month: number[];
  notes: string;
}

const COLUMNS = sql`
  year, avg_door_cents, avg_cooler_cents, house_cut_cents, artist_split_pct::float8 as artist_split_pct,
  sound_cents, supplies_cents, fee_pct::float8 as fee_pct, session_cents,
  shows_by_month, sessions_by_month, producing_by_month, notes
`;

function fromRow(r: Row): Plan {
  return {
    year: r.year,
    avgDoorCents: r.avg_door_cents,
    avgCoolerCents: r.avg_cooler_cents,
    houseCutCents: r.house_cut_cents,
    artistSplitPct: r.artist_split_pct,
    soundCents: r.sound_cents,
    suppliesCents: r.supplies_cents,
    feePct: r.fee_pct,
    sessionCents: r.session_cents,
    showsByMonth: r.shows_by_month,
    sessionsByMonth: r.sessions_by_month,
    producingByMonth: r.producing_by_month,
    notes: r.notes,
  };
}

export async function getPlan(year: number): Promise<Plan | null> {
  const [row] = await sql<Row[]>`select ${COLUMNS} from budgets where year = ${year}`;
  return row ? fromRow(row) : null;
}

// A starting point for a year with no plan: the nearest earlier plan's
// averages and counts, else blanks.
export async function planTemplate(year: number): Promise<Plan> {
  const [row] = await sql<Row[]>`select ${COLUMNS} from budgets where year < ${year} order by year desc limit 1`;
  return row ? { ...fromRow(row), year, notes: '' } : blankPlan(year);
}

export async function savePlan(p: Plan): Promise<Plan> {
  const [row] = await sql<Row[]>`
    insert into budgets (year, avg_door_cents, avg_cooler_cents, house_cut_cents, artist_split_pct, sound_cents,
                         supplies_cents, fee_pct, session_cents, shows_by_month, sessions_by_month, producing_by_month, notes, updated_at)
    values (${p.year}, ${p.avgDoorCents}, ${p.avgCoolerCents}, ${p.houseCutCents}, ${p.artistSplitPct}, ${p.soundCents},
            ${p.suppliesCents}, ${p.feePct}, ${p.sessionCents}, ${p.showsByMonth}::int[], ${p.sessionsByMonth}::int[], ${p.producingByMonth}::int[], ${p.notes}, now())
    on conflict (year) do update set
      avg_door_cents = excluded.avg_door_cents, avg_cooler_cents = excluded.avg_cooler_cents,
      house_cut_cents = excluded.house_cut_cents, artist_split_pct = excluded.artist_split_pct,
      sound_cents = excluded.sound_cents, supplies_cents = excluded.supplies_cents, fee_pct = excluded.fee_pct,
      session_cents = excluded.session_cents, shows_by_month = excluded.shows_by_month,
      sessions_by_month = excluded.sessions_by_month, producing_by_month = excluded.producing_by_month,
      notes = excluded.notes, updated_at = now()
    returning ${COLUMNS}
  `;
  return fromRow(row);
}

// What's on the calendar per month, as a guide next to the planned counts:
// scheduled shows, and confirmed rehearsal sessions (Chicago month).
export async function bookedByMonth(year: number): Promise<{ shows: number[]; sessions: number[] }> {
  const [showRows, sessionRows] = await Promise.all([
    sql<{ m: number; n: number }[]>`
      select extract(month from sh.date)::int as m, count(*)::int as n
      from shows sh
      where sh.date >= ${`${year}-01-01`} and sh.date <= ${`${year}-12-31`} and sh.status = 'scheduled'
      group by 1
    `,
    sql<{ m: number; n: number }[]>`
      select extract(month from b.starts_at at time zone ${TIME_ZONE})::int as m, count(*)::int as n
      from rehearsal_bookings b
      where b.status = 'confirmed'
        and extract(year from b.starts_at at time zone ${TIME_ZONE})::int = ${year}
      group by 1
    `,
  ]);
  const fill = (rows: { m: number; n: number }[]) => {
    const out = Array(12).fill(0) as number[];
    for (const r of rows) out[r.m - 1] = r.n;
    return out;
  };
  return { shows: fill(showRows), sessions: fill(sessionRows) };
}
