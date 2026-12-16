import { getResendClient } from './email';
import { emailFrom } from './email-sender';
import { isOwnTicketsUrl } from './donation-tiers';
import type { Show } from './shows';
import { splitName } from './name';
import { SITE_URL } from './site';
import { emailDocument, emailP, emailTextFooter } from './email-layout';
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
  copy: ConfirmationCopy = {}
): { subject: string; html: string; text: string } {
  const formattedDate = formatShowDate(show.date);
  // Off production lib/shows' guard may have turned a Square link into a
  // relative /checkout path; an email needs it absolute.
  const absTicketUrl = show.ticketUrl?.startsWith('/') ? `${SITE_URL}${show.ticketUrl}` : show.ticketUrl;
  const ticketUrl =
    absTicketUrl && guests > 1 && isOwnTicketsUrl(absTicketUrl) ? `${absTicketUrl}?qty=${guests}` : absTicketUrl;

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
    });
  const { html, text } = renderConfirmationBody(template, vars);
  return {
    subject: renderConfirmationSubject(copy.subject?.trim() || STANDARD_SUBJECT.rsvp, vars),
    html: emailDocument({ preheader: `${show.title} · ${formattedDate} · the address and details`, body: html }),
    text,
  };
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );
}

// Renders an admin-authored plain-text blast: `{name}` (any case) becomes the
// recipient's first name (or "there"); blank lines are paragraphs, single
// newlines line breaks. Escaping happens after token substitution so a first
// name with special chars stays safe. Returns the HTML and the
// personalised plain text.
export function renderRsvpBlast(name: string, bodyText: string): { html: string; text: string } {
  const firstName = splitName(name).firstName || 'there';
  const personalized = bodyText.replace(/\{name\}/gi, firstName);
  const body = escapeHtml(personalized)
    .split(/\n{2,}/)
    .map((paragraph) => emailP(paragraph.replace(/\n/g, '<br>')))
    .join('');
  return { html: emailDocument({ body }), text: personalized + emailTextFooter() };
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
}: {
  recipients: { name: string; email: string }[];
  subject: string;
  bodyText: string;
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
      ...renderRsvpBlast(r.name, bodyText),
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
}: {
  show: Show;
  name: string;
  email: string;
  guests?: number;
  copy?: ConfirmationCopy;
}): Promise<void> {
  const from = emailFrom();
  if (!from) throw new Error('RESEND_FROM_EMAIL is not set');

  const { subject, html, text } = renderRsvpConfirmationEmail(show, name, guests, copy);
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
