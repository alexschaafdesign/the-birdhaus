// Twice-daily RSVP + advance-ticket digest to the house inbox, in place of a BCC
// on every confirmation. Run by /api/cron/activity-digest.
//
// Covers everything since the last digest, not a fixed number of hours. The
// marker is an admin_alerts row, locked for the whole run and moved only if the
// send worked: a failed send is picked up by the next digest, and a cron
// delivered twice finds nothing left to report.

import { sql } from './db';
import { getResendClient } from './email';
import { emailFrom } from './email-sender';
import { renderActivityDigest, type DigestPurchase, type DigestRsvp, type DigestShow } from './activity-digest-email';

const MARKER = 'activity-digest';

function notifyTo(): string {
  return process.env.ADMIN_NOTIFY_EMAIL || 'alex@thebirdhaus.org';
}

export async function sendActivityDigest(): Promise<{ rsvps: number; purchases: number; emailed: boolean }> {
  return sql.begin(async (tx) => {
    // First run ever: reach back over the longest gap between digests (9pm to 10am).
    await tx`
      insert into admin_alerts (key, last_sent_at) values (${MARKER}, now() - interval '13 hours')
      on conflict (key) do nothing
    `;
    // Timestamps stay text: a JS Date would drop the microseconds.
    const [{ since }] = await tx<{ since: string }[]>`
      select last_sent_at::text as since from admin_alerts where key = ${MARKER} for update
    `;
    // After the lock, so a run that waited on another starts where that one ended.
    const [{ until }] = await tx<{ until: string }[]>`select clock_timestamp()::text as until`;

    // Re-submitting the form updates the RSVP in place and re-stamps the
    // confirmation; that shows as an update. (The minute keeps a brand-new
    // RSVP's own confirmation from counting as one.)
    const rsvps = await tx<DigestRsvp[]>`
      select show_id::int as "showId", name, email, guests,
        created_at <= ${since}::timestamptz as updated
      from rsvps
      where (created_at > ${since}::timestamptz and created_at <= ${until}::timestamptz)
         or (confirmation_email_sent_at > ${since}::timestamptz
             and confirmation_email_sent_at <= ${until}::timestamptz
             and confirmation_email_sent_at > created_at + interval '1 minute')
      order by created_at
    `;
    // Advance sales only, like the emails this replaces: door donations are
    // people already in the room. created_at (when we recorded it) rather than
    // Square's time, so a late webhook isn't missed.
    const purchases = await tx<DigestPurchase[]>`
      select tp.show_id::int as "showId", r.name, tp.buyer_email as email,
        tp.quantity, tp.amount_cents as "amountCents"
      from ticket_purchases tp
      left join lateral (
        select name from rsvps
        where show_id = tp.show_id
          and (lower(email) = lower(tp.buyer_email) or buyer_email = lower(tp.buyer_email))
        order by id limit 1
      ) r on true
      where tp.created_at > ${since}::timestamptz and tp.created_at <= ${until}::timestamptz
        and tp.source = 'webhook' and tp.channel = 'advance' and tp.status = 'completed'
        and tp.show_id is not null
      order by tp.created_at
    `;

    const showIds = [...new Set([...rsvps, ...purchases].map((row) => row.showId))];
    const shows = showIds.length
      ? await tx<DigestShow[]>`
          select s.id::int as id, s.title, s.date::text as date,
            coalesce((select sum(guests) from rsvps where show_id = s.id), 0)::int as "rsvpGuests",
            coalesce((
              select sum(quantity) from ticket_purchases
              where show_id = s.id and status = 'completed' and channel = 'advance'
            ), 0)::int as "ticketsSold"
          from shows s where s.id in ${tx(showIds)}
          order by s.date, s.id
        `
      : [];

    const email = renderActivityDigest({ shows, rsvps, purchases });
    if (email) {
      const from = emailFrom();
      if (!from) throw new Error('RESEND_FROM_EMAIL is not set');
      const { error } = await getResendClient('activity-digest').emails.send({ from, to: notifyTo(), ...email });
      if (error) throw new Error(`Resend send failed: ${JSON.stringify(error)}`);
    }
    await tx`update admin_alerts set last_sent_at = ${until}::timestamptz where key = ${MARKER}`;
    return { rsvps: rsvps.length, purchases: purchases.length, emailed: email !== null };
  });
}
