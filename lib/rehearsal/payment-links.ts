import { sql } from '../db';
import { deletePaymentLink } from '../square';

// Withdraws open Square checkouts for these bookings, so nobody pays for a
// session that was cancelled, moved, repriced or settled another way. Only ever
// best effort: a payment that slips through is still recorded, and Alex is told
// (payments.ts). Separate file so the booking writes can call it without
// pulling in the emails.
export async function closeOpenPayments(bookingIds: number[]): Promise<void> {
  if (bookingIds.length === 0) return;
  try {
    const rows = await sql<{ linkId: string }[]>`
      update rehearsal_payments set status = 'closed'
      where status = 'open'
        and id in (select payment_id from rehearsal_payment_items where booking_id in ${sql(bookingIds)})
      returning square_link_id as "linkId"
    `;
    for (const r of rows) {
      try {
        await deletePaymentLink(r.linkId);
      } catch (e) {
        console.warn(`[rehearsal] could not delete payment link ${r.linkId}`, e);
      }
    }
  } catch (e) {
    console.error('[rehearsal] open payments not closed', e);
  }
}
