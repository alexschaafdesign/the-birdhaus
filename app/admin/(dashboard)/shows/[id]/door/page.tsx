import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { getRsvpsForShow } from '@/lib/rsvps';
import { getShowPurchaseMatches } from '@/lib/square';
import { getOrCreateDoorToken } from '@/lib/door-token';
import Link from 'next/link';
import RsvpSummary from '@/components/admin/RsvpSummary';
import ShowTabTodos from '@/components/admin/ShowTabTodos';
import ShowForm from '@/components/admin/ShowForm';
import { getOneShowHealth } from '@/lib/show-health-data';
import { openTodos } from '@/lib/show-health';
import { getTodayCentral } from '@/lib/shows';
import { loadShowFormData } from '../form-data';

export const dynamic = 'force-dynamic';

// The RSVPs tab: how people get in (Tickets: advance tickets, Square, or a
// promoter's link, which also decides whether the show page has the RSVP
// form) and the RSVPs and door list, plus a pointer to this night's TV (which
// runs itself from the Overview's schedule). Before the show is announced,
// Tickets leads (it's being set up); once announced, the RSVP list leads and
// Tickets sits below it.
export default async function ShowDoorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const showId = Number(id);
  if (!Number.isInteger(showId)) notFound();

  const [show] = await sql<
    { id: number; title: string; date: string; ticket_limit: number | null; announced: boolean }[]
  >`
    select id, title, date::text as date, ticket_limit, announced
    from shows where id = ${showId}
  `;
  if (!show) notFound();

  const [rsvpSummary, formData, facts] = await Promise.all([
    getRsvpsForShow(showId),
    loadShowFormData(showId),
    getOneShowHealth(showId),
  ]);
  if (!formData) notFound();
  // Marks on the Tickets section ("No advance tickets").
  const todos = facts ? openTodos(facts, getTodayCentral()) : {};

  // Lazily mint the kiosk token so the "Door check-in" link resolves the first
  // time the host opens this tab.
  const doorToken = await getOrCreateDoorToken(showId);

  // Match Square donation purchases to this show, then to people by email.
  // Best-effort: returns empty matches if Square is off or the show was never synced.
  const { purchasesByEmail, unmatchedBuyers } = await getShowPurchaseMatches(
    showId,
    rsvpSummary.rsvps.map((r) => ({ email: r.email, buyerEmail: r.buyer_email })),
  );

  const tickets = (
    <ShowForm
      mode="edit"
      embedded
      section="tickets"
      todos={todos}
      initialValues={formData.initialValues}
      isPast={formData.isPastShow}
      nightDate={formData.nightDate}
    />
  );

  return (
    <div className="space-y-8">
    <ShowTabTodos showId={showId} keys={['no-rsvps']} />
    {!show.announced && tickets}
    <RsvpSummary
      showId={show.id}
      showTitle={show.title}
      showDate={show.date}
      ticketLimit={show.ticket_limit}
      doorToken={doorToken}
      {...rsvpSummary}
      purchasesByEmail={purchasesByEmail}
      unmatchedBuyers={unmatchedBuyers}
    />
    {show.announced && tickets}
    <p className="border-t border-surface-ink pt-4 text-data-caption-13 text-surface-ink/60 max-w-2xl">
      TV: on the night, the screen shows this show&apos;s schedule from the Overview tab automatically.{' '}
      <Link href={`/admin/shows/${showId}/tv`} className="underline underline-offset-2 hover:text-accent-red">
        Customize this night&apos;s TV →
      </Link>
    </p>
    </div>
  );
}
