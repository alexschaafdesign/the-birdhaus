import { sql } from './db';

// What Square recorded for one show, in dollars, refunds left out: our own
// ticket_purchases rows (written by the Square webhook), advance and door QR
// (lib/door-mode) apart. `everSold` is false when no row exists at all.
export type SquareSales = { advance: number; door: number; total: number; everSold: boolean };

export async function getSquareSales(showId: number): Promise<SquareSales> {
  const [row] = await sql<{ advance: number; door: number; rows: number }[]>`
    select
      coalesce(sum(amount_cents) filter (where status = 'completed' and channel = 'advance'), 0)::int as advance,
      coalesce(sum(amount_cents) filter (where status = 'completed' and channel = 'door'), 0)::int as door,
      count(*)::int as rows
    from ticket_purchases where show_id = ${showId}
  `;
  return {
    advance: row.advance / 100,
    door: row.door / 100,
    total: (row.advance + row.door) / 100,
    everSold: row.rows > 0,
  };
}
