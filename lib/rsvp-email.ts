import { getResendClient } from './email';
import { emailFrom } from './email-sender';
import type { Show } from './shows';
import { splitName } from './name';
import { emailDocument } from './email-layout';
import { blastTicketLink, renderRsvpBlast } from './rsvp-blast';
import { standardBody, STANDARD_SUBJECT, type ConfirmationCopy } from './confirmation-starter';
import { renderConfirmationBody, renderConfirmationSubject, type ConfirmationVars } from './confirmation-render';

const BCC_EMAIL = 'alex@thebirdhaus.org';

// Matches the old Apps Script's `Utilities.formatDate(dateObj, tz, 'EEEE, MMMM d')` —
// weekday + month + day, no year, no ordinal suffix (e.g. "Saturday, August 15").
function formatShowDate(isoDate: string): string {
  const dateObj = new Date(isoDate + 'T00:00:00');
  return dateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

// The RSVP confirmation (plain email shell, lib/email-layout): the standard text
// (lib/confirmation-starter) or the show's own. In the standard one the donate
// paragraph and button only appear when the show has a ticket link, and the
// doors line only when both times are set.
export function renderRsvpConfirmationEmail(
  show: Pick<Show, 'title' | 'date' | 'doorsTime' | 'showTime' | 'flyer' | 'ticketUrl'>,
  name: string,
  // The party size RSVP'd, so the donate link opens /tickets at that quantity.
  guests = 1,
  copy: ConfirmationCopy = {},
  {
    ref = null,
    spotsLeft = null,
  }: {
    // Signed RSVP reference (lib/rsvp-ref), carried to checkout from the link.
    ref?: string | null;
    // More RSVPs than room (lib/high-demand): the spots still open online.
    spotsLeft?: number | null;
  } = {}
): { subject: string; html: string; text: string } {
  const formattedDate = formatShowDate(show.date);
  const ticketUrl = blastTicketLink(show.ticketUrl, guests, ref) ?? undefined;

  const vars: ConfirmationVars = {
    text: {
      name: splitName(name).firstName || 'there',
      show: show.title,
      date: formattedDate,
      doors: show.doorsTime,
      music: show.showTime,
    },
    buttons: { 'donate button': { href: ticketUrl, label: 'Donate here to lock in your spot', textLabel: 'Donate here to lock in your spot' } },
    flyer: show.flyer ? { src: show.flyer, alt: `${show.title} flyer` } : null,
  };
  const template =
    copy.body?.trim() ||
    standardBody('rsvp', {
      note: copy.note,
      hasTimes: Boolean(show.doorsTime && show.showTime),
      hasTickets: Boolean(ticketUrl),
      spotsLeft,
    });
  const { html, text } = renderConfirmationBody(template, vars);
  return {
    subject: renderConfirmationSubject(copy.subject?.trim() || STANDARD_SUBJECT.rsvp, vars),
    html: emailDocument({ preheader: `${show.title} · ${formattedDate} · the address and details`, body: html }),
    text,
  };
}

// Sends one custom message to every recipient via Resend's batch API (up to 100
// per request, so we chunk). Each message is personalized, so the batch carries
// distinct html per recipient. Returns a per-recipient failure list; a whole
// chunk is marked failed if its batch request errors. No BCC here (unlike the
// confirmation email) — bcc'ing every message would flood the house inbox.
export async function sendRsvpBlast({
  recipients,
  subject,
  bodyText,
  button = false,
}: {
  // `link`: that person's donate link, for {link} and the button.
  recipients: { name: string; email: string; link?: string | null }[];
  subject: string;
  bodyText: string;
  // End each email with a donate button (non-buyers), unless {link} is used.
  button?: boolean;
}): Promise<{ sent: number; failed: { email: string; error: string }[] }> {
  const from = emailFrom();
  if (!from) throw new Error('RESEND_FROM_EMAIL is not set');

  const client = getResendClient('rsvp-blast');
  const failed: { email: string; error: string }[] = [];
  let sent = 0;

  const CHUNK_SIZE = 100;
  for (let i = 0; i < recipients.length; i += CHUNK_SIZE) {
    const chunk = recipients.slice(i, i + CHUNK_SIZE);
    const payload = chunk.map((r) => ({
      from,
      to: r.email,
      subject,
      ...renderRsvpBlast(r.name, bodyText, { link: r.link ?? null, button }),
    }));

    try {
      const { error } = await client.batch.send(payload);
      if (error) {
        const message = typeof error === 'string' ? error : JSON.stringify(error);
        for (const r of chunk) failed.push({ email: r.email, error: message });
      } else {
        sent += chunk.length;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      for (const r of chunk) failed.push({ email: r.email, error: message });
    }
  }

  return { sent, failed };
}

export async function sendRsvpConfirmationEmail({
  show,
  name,
  email,
  guests = 1,
  copy,
  ref = null,
  spotsLeft = null,
}: {
  show: Show;
  name: string;
  email: string;
  guests?: number;
  copy?: ConfirmationCopy;
  ref?: string | null;
  spotsLeft?: number | null;
}): Promise<void> {
  const from = emailFrom();
  if (!from) throw new Error('RESEND_FROM_EMAIL is not set');

  const { subject, html, text } = renderRsvpConfirmationEmail(show, name, guests, copy, { ref, spotsLeft });
  const { error } = await getResendClient('rsvp-confirmation').emails.send({
    from,
    to: email,
    bcc: BCC_EMAIL,
    subject,
    html,
    text,
  });
  if (error) throw new Error(`Resend send failed: ${JSON.stringify(error)}`);
}
