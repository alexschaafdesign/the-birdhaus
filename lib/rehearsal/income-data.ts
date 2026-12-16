import { sql } from '../db';
import { TIME_ZONE } from './availability.ts';
import { allWillBeFree } from './free-sessions-data';
import type { IncomeSession } from './income.ts';

// Loads the sessions Money → Rehearsal Income adds up (lib/rehearsal/income.ts): confirmed
// sessions, plus live requests (not expired, not started). A change request
// waiting to replace a confirmed session is left out, so a move isn't counted
// twice. Tours are free, so they're left out too. Months are Chicago months of the session's start.
export async function incomeSessions(fromMonth: string, toMonth: string): Promise<IncomeSession[]> {
  const [rows, willBeFree] = await Promise.all([
    sql<IncomeSession[]>`
    select b.id::int as id, b.catalogue_id as "catalogueId", b.band_id::int as "bandId", r.name as "bandName",
           b.starts_at as "startsAt", b.ends_at as "endsAt", b.status,
           b.payment_status as "paymentStatus", b.payment_method as "paymentMethod",
           b.payment_provider as "paymentProvider", case when b.prepay then b.price_cents end as "savedCents",
           s.freq as "seriesFreq", r.comped as "bandComped", r.special_rate_cents as "bandRateCents", r.rate_notes as "rateNotes",
           to_char(b.starts_at at time zone ${TIME_ZONE}, 'YYYY-MM') as month
    from rehearsal_bookings b
    join rehearsal_bands r on r.id = b.band_id
    left join rehearsal_series s on s.id = b.series_id
    where to_char(b.starts_at at time zone ${TIME_ZONE}, 'YYYY-MM') between ${fromMonth} and ${toMonth}
      and b.kind = 'rehearsal'
      and (
        b.status = 'confirmed'
        or (b.status = 'pending' and b.expires_at > now() and b.starts_at > now() and b.replaces_booking_id is null)
      )
    order by b.starts_at
  `,
    allWillBeFree(),
  ]);
  return rows.map((s) => ({ ...s, willBeFree: willBeFree.has(s.id) }));
}
