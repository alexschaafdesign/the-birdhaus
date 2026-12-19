import { approveBookings, declineBookings, syncSeriesStatus } from './decisions';
import { sendApprovedEmail, sendDeclinedEmail } from './emails';
import { sql } from '../db';
import { extendSeries } from './series-extend';

// Approve or decline, then email the band. `note` is Alex's message to the
// band: on a decline it's saved as the decline reason too; on an approve it's
// only in the email. Shared by the signed review page
// and admin Requests. The write stands even if the email fails; the result
// says so and admin shows "not emailed" with a resend.

export type DecideResult = { changed: number[]; emailed: boolean };

export async function decide(action: 'approve' | 'decline', ids: number[], note = ''): Promise<DecideResult> {
  if (action === 'approve') {
    const changed = await approveBookings(ids);
    await syncSeriesStatus(changed);
    const emailed = changed.length ? await sendApprovedEmail(changed, { message: note }) : false;
    // An approved series also takes any dates that came into the window while
    // it waited (the daily run keeps it going after that).
    if (changed.length) {
      const series = await sql<{ id: number }[]>`
        select distinct series_id::int as id from rehearsal_bookings where id in ${sql(changed)} and series_id is not null
      `;
      if (series.length) await extendSeries({ seriesIds: series.map((r) => r.id) });
    }
    return { changed, emailed };
  }
  const changed = await declineBookings(ids, note);
  await syncSeriesStatus(changed);
  return { changed, emailed: changed.length ? await sendDeclinedEmail(changed, note) : false };
}
