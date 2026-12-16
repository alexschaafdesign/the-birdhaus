import { sql } from '../db';
import { freeCards, planFree, projectedFree, type FreeCard, type FreeInput } from './free-sessions.ts';

// Loads and saves free sessions (rules: free-sessions.ts). syncFree runs after
// anything that can change a band's sessions or payments, and in the daily
// job, which also catches anything a failed sync left behind.

type Row = FreeInput & { bandId: number };

// Brings the bands' free sessions up to date. The booking or payment that led
// here is already saved, so a failure is logged, not thrown.
export async function syncFree(bandIds: number[]): Promise<void> {
  for (const bandId of new Set(bandIds)) {
    try {
      await syncBand(bandId);
    } catch (e) {
      console.error(`[rehearsal] free sessions not updated for band ${bandId}`, e);
    }
  }
}

export async function syncFreeForBookings(bookingIds: number[]): Promise<void> {
  if (bookingIds.length === 0) return;
  const rows = await sql<{ id: number }[]>`
    select distinct band_id::int as id from rehearsal_bookings where id in ${sql(bookingIds)}
  `;
  await syncFree(rows.map((r) => r.id));
}

export async function syncAllFree(): Promise<void> {
  const rows = await sql<{ id: number }[]>`
    select distinct band_id::int as id from rehearsal_bookings where payment_status in ('paid', 'free')
  `;
  await syncFree(rows.map((r) => r.id));
}

async function syncBand(bandId: number): Promise<void> {
  await sql.begin(async (tx) => {
    // One sync per band at a time.
    const [band] = await tx<{ eligible: boolean }[]>`
      select not comped and special_rate_cents is null as eligible
      from rehearsal_bands where id = ${bandId} for no key update
    `;
    if (!band) return;
    // A cancelled free session gives the free one back.
    await tx`
      update rehearsal_bookings set payment_status = 'unpaid', updated_at = now()
      where band_id = ${bandId} and payment_status = 'free' and status <> 'confirmed'
    `;
    // Moved to comped or a special rate: free ones they already have stay.
    if (!band.eligible) return;
    const sessions = await tx<FreeInput[]>`
      select id::int as id, starts_at as "startsAt", ends_at as "endsAt", payment_status as "paymentStatus"
      from rehearsal_bookings
      where band_id = ${bandId} and kind = 'rehearsal' and status = 'confirmed'
        and not (payment_status = 'unpaid' and paid_cents > 0) -- part paid: finish paying it
      for update
    `;
    const plan = planFree(sessions);
    if (plan.unfree.length) {
      await tx`
        update rehearsal_bookings set payment_status = 'unpaid', updated_at = now() where id in ${tx(plan.unfree)}
      `;
    }
    if (plan.free.length) {
      await tx`
        update rehearsal_bookings set payment_status = 'free', updated_at = now() where id in ${tx(plan.free)}
      `;
    }
  });
}

export interface BandFree {
  eligible: boolean; // false = comped or special rate: no free-session count
  cards: FreeCard[];
  willBeFree: number[]; // unpaid sessions that turn free once the ones before them are paid
}

// `alsoPending`: bookings still waiting for approval to count as if approved
// (for the estimate on a request).
export async function bandFree(bandId: number, alsoPending: number[] = []): Promise<BandFree> {
  const [[band], sessions] = await Promise.all([
    sql<{ eligible: boolean }[]>`
      select not comped and special_rate_cents is null as eligible from rehearsal_bands where id = ${bandId}
    `,
    sql<FreeInput[]>`
      select id::int as id, starts_at as "startsAt", ends_at as "endsAt", payment_status as "paymentStatus"
      from rehearsal_bookings
      where band_id = ${bandId} and kind = 'rehearsal'
        and (status = 'confirmed' or id = any(${alsoPending}::bigint[]))
        and not (payment_status = 'unpaid' and paid_cents > 0)
    `,
  ]);
  if (!band?.eligible) return { eligible: false, cards: [], willBeFree: [] };
  return { eligible: true, cards: freeCards(sessions), willBeFree: projectedFree(sessions) };
}

// Every band's sessions that will turn free, for expected income.
export async function allWillBeFree(): Promise<Set<number>> {
  const rows = await sql<Row[]>`
    select b.id::int as id, b.band_id::int as "bandId", b.starts_at as "startsAt", b.ends_at as "endsAt",
           b.payment_status as "paymentStatus"
    from rehearsal_bookings b
    join rehearsal_bands r on r.id = b.band_id
    where b.kind = 'rehearsal' and b.status = 'confirmed' and not r.comped and r.special_rate_cents is null
      and not (b.payment_status = 'unpaid' and b.paid_cents > 0)
  `;
  const byBand = new Map<number, Row[]>();
  for (const r of rows) byBand.set(r.bandId, [...(byBand.get(r.bandId) ?? []), r]);
  return new Set([...byBand.values()].flatMap(projectedFree));
}
