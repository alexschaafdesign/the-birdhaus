import { cache } from 'react';
import { sql } from './db';
import type { ShowHealthFacts } from './show-health';
import { isLineupTitle, lineupTitle } from './catalogue';

// The facts behind computeIssues for every show (or one, by id). One query, so
// the shows list and a single show's workspace read identical numbers.
export async function getShowHealthFacts(showId?: number): Promise<ShowHealthFacts[]> {
  const where = showId === undefined ? sql`` : sql`where s.id = ${showId}`;
  const rows = await sql<(ShowHealthFacts & { billed_names: string[] | null; band_names: string[] | null })[]>`
    select
      s.id, s.slug, s.title, s.date::text as date, s.announced, s.is_private, s.flyer,
      s.sound_engineer_name, s.rsvp_form, s.ticket_url, s.external_ticket_url, s.target_band_count, s.ignored_health_checks, s.advance_sent,
      s.needs_sound_engineer,
      coalesce(b.band_count, 0)::int as band_count,
      coalesce(r.rsvp_count, 0)::int as rsvp_count,
      coalesce(r.guest_count, 0)::int as guest_count,
      coalesce(st.sound_paid, false) as sound_paid,
      coalesce(st.photographer_paid, false) as photographer_paid,
      st.photographer_name,
      coalesce(bp.bands_paid_count, 0)::int as bands_paid_count,
      coalesce(vc.bands_with_video_count, 0)::int as bands_with_video_count,
      coalesce(ii.bands_missing_inputs, 0)::int as bands_missing_inputs,
      coalesce(tp.tickets_sold, 0)::int as tickets_sold,
      coalesce(tp.revenue_cents, 0)::int as revenue_cents,
      s.ticket_limit,
      coalesce(ce.credited_extra, 0)::int as credited_extra,
      ln.billed_names, ln.band_names
    from shows s
    left join (
      -- The lineup in bill order, to tell a lineup-only title from a real one.
      select sb.show_id,
        array_agg(coalesce(nullif(trim(sb.billed_as), ''), bd.name) order by sb.sort_order) as billed_names,
        array_agg(bd.name order by sb.sort_order) as band_names
      from show_bands sb
      join bands bd on bd.id = sb.band_id
      group by sb.show_id
    ) ln on ln.show_id = s.id
    left join (
      select show_id, count(*) as band_count
      from show_bands
      group by show_id
    ) b on b.show_id = s.id
    left join (
      select show_id, count(*) as rsvp_count, sum(guests) as guest_count
      from rsvps
      group by show_id
    ) r on r.show_id = s.id
    left join settlements st on st.show_id = s.id
    left join (
      -- Excluded bands aren't part of the payout, so count them as "paid" here
      -- to keep the post-show check from flagging them as unpaid.
      select show_id, count(*) filter (where paid or excluded) as bands_paid_count
      from show_bands
      group by show_id
    ) bp on bp.show_id = s.id
    left join (
      select sb.show_id, count(distinct sb.band_id) as bands_with_video_count
      from show_bands sb
      join band_videos bv on bv.band_id = sb.band_id
      join show_videos sv on sv.video_id = bv.video_id and sv.show_id = sb.show_id
      group by sb.show_id
    ) vc on vc.show_id = s.id
    left join (
      -- Non-excluded lineup bands with no input items recorded yet (show_input_items
      -- only ever holds non-excluded bands), to flag missing input lists / stage plots.
      select sb.show_id, count(*) as bands_missing_inputs
      from show_bands sb
      where not sb.excluded
        and not exists (
          select 1 from show_input_items sii
          where sii.show_id = sb.show_id and sii.band_id = sb.band_id
        )
      group by sb.show_id
    ) ii on ii.show_id = s.id
    left join (
      -- Advance ticket sales recorded by the Square webhook / backfill.
      select show_id, sum(quantity) as tickets_sold, sum(amount_cents) as revenue_cents
      from ticket_purchases
      where status = 'completed' and channel = 'advance' and show_id is not null
      group by show_id
    ) tp on tp.show_id = s.id
    left join (
      -- Extra heads from per-RSVP manual credits: for each credited RSVP,
      -- max(0, credited_tickets − what that RSVP actually bought).
      select r.show_id,
        sum(greatest(0, r.credited_tickets - coalesce(b.bought, 0))) as credited_extra
      from rsvps r
      left join lateral (
        select sum(tp2.quantity) as bought
        from ticket_purchases tp2
        where tp2.show_id = r.show_id and tp2.status = 'completed' and tp2.channel = 'advance'
          and (
            lower(tp2.buyer_email) = lower(r.email)
            or (r.buyer_email is not null and lower(tp2.buyer_email) = r.buyer_email)
          )
      ) b on true
      where r.credited_tickets is not null
      group by r.show_id
    ) ce on ce.show_id = s.id
    ${where}
    order by s.date desc
  `;
  // A title that's only the lineup spelled out (including the older
  // "A, B, and C" form) shows as today's dotted lineup title.
  return rows.map(({ billed_names, band_names, ...row }) => {
    const billed = billed_names ?? [];
    const title = billed.length && isLineupTitle(row.title, billed, band_names ?? billed) ? lineupTitle(billed) : row.title;
    return { ...row, title };
  });
}

// One show's facts, deduped per request (the workspace layout and the
// Overview page both read it).
export const getOneShowHealth = cache(async (showId: number): Promise<ShowHealthFacts | null> => {
  const [row] = await getShowHealthFacts(showId);
  return row ?? null;
});
