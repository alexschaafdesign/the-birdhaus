import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { renderRsvpConfirmationEmail } from '@/lib/rsvp-email';
import { renderDonationConfirmationEmail } from '@/lib/ticket-email';
import { ISO_DATE_RE } from '@/lib/shows';
import { guardTicketUrl } from '@/lib/staging';

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

// The show form's "Preview email": both confirmation emails, rendered by the
// same functions that send them, from what's in the form right now. Reads and
// writes nothing, sends nothing. The recipient is made up.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const title = text(body?.title);
  const date = text(body?.date);
  if (!title || !ISO_DATE_RE.test(date)) {
    return NextResponse.json({ error: 'Add a title and date first' }, { status: 400 });
  }
  const doorsTime = text(body.doorsTime) || undefined;
  const showTime = text(body.showTime) || undefined;
  const note = text(body.note) || null;
  // The show's /shows/ id, for links. A show not created yet has none.
  const showParam = text(body.showParam);

  const rsvp = renderRsvpConfirmationEmail(
    {
      title,
      date,
      doorsTime,
      showTime,
      flyer: text(body.flyer) || undefined,
      ticketUrl: guardTicketUrl(text(body.ticketUrl) || undefined, showParam),
    },
    'Sam Sample',
    1,
    { note, subject: text(body.rsvpEmailSubject), body: text(body.rsvpEmailBody) }
  );
  const donation = renderDonationConfirmationEmail({
    showTitle: title,
    showDate: date,
    doorsTime,
    showTime,
    slug: showParam,
    quantity: 1,
    amountCents: 2000,
    copy: { note, subject: text(body.donationEmailSubject), body: text(body.donationEmailBody) },
  });

  return NextResponse.json({
    rsvp: { subject: rsvp.subject, html: rsvp.html },
    donation: { subject: donation.subject, html: donation.html },
  });
}
