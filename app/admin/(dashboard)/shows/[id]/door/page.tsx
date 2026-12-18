import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { getRsvpsForShow } from '@/lib/rsvps';
import { getShowPurchaseMatches } from '@/lib/square';
import { getOrCreateDoorToken } from '@/lib/door-token';
import Link from 'next/link';
import RsvpSummary from '@/components/admin/RsvpSummary';
import ShowTabTodos from '@/components/admin/ShowTabTodos';

export const dynamic = 'force-dynamic';

// The RSVPs tab: the RSVPs and door list, plus a pointer to this night's TV
// (which runs itself from the Overview's schedule). Ticket setup lives at the
// bottom of the Overview.
export default async function ShowDoorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const showId = Number(id);
  if (!Number.isInteger(showId)) notFound();

  const [show] = await sql<
    { id: number; title: string; date: string; ticket_limit: number | null; has_ticket_link: boolean }[]
  >`
    select id, title, date::text as date, ticket_limit, (ticket_url is not null and ticket_url <> '') as has_ticket_link
    from shows where id = ${showId}
  `;
  if (!show) notFound();

  const rsvpSummary = await getRsvpsForShow(showId);

  // The latest RSVP blast to each audience, for the composer's "last sent".
  const blasts = await sql<
    { audience: 'all' | 'not-bought'; subject: string; sentCount: number; sentAt: string }[]
  >`
    select distinct on (audience) audience, subject, sent_count as "sentCount",
      to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "sentAt"
    from rsvp_blasts
    where show_id = ${showId}
    order by audience, created_at desc
  `;
  const lastBlasts = Object.fromEntries(blasts.map((b) => [b.audience, b]));

  // Lazily mint the kiosk token so the "Door check-in" link resolves the first
  // time the host opens this tab.
  const doorToken = await getOrCreateDoorToken(showId);

  // Match this show's ticket purchases (refunds left out) to people by email.
  const { purchasesByEmail, unmatchedBuyers } = await getShowPurchaseMatches(
    showId,
    rsvpSummary.rsvps.map((r) => ({ email: r.email, buyerEmail: r.buyer_email })),
  );

  return (
    <div className="space-y-8">
    <ShowTabTodos showId={showId} keys={['no-rsvps']} />
    <RsvpSummary
      showId={show.id}
      showTitle={show.title}
      showDate={show.date}
      ticketLimit={show.ticket_limit}
      hasTicketLink={show.has_ticket_link}
      lastBlasts={lastBlasts}
      doorToken={doorToken}
      {...rsvpSummary}
      purchasesByEmail={purchasesByEmail}
      unmatchedBuyers={unmatchedBuyers}
    />
    <p className="border-t border-surface-ink pt-4 text-data-caption-13 text-surface-ink/60 max-w-2xl">
      TV: on the night, the screen shows this show&apos;s schedule from the Overview tab automatically.{' '}
      <Link href={`/admin/shows/${showId}/tv`} className="underline underline-offset-2 hover:text-accent-red">
        Customize this night&apos;s TV →
      </Link>
    </p>
    </div>
  );
}
