// Buyer confirmation for a Square ticket purchase, sent by the Square payment
// webhook. Same lazy Resend client pattern as lib/rsvp-email.ts (missing key
// must never break `next build`), same voice as the RSVP confirmation. BCCs the
// house inbox, which doubles as a passive per-sale heads-up.

import { getResendClient } from './email';
import { emailFrom } from './email-sender';
import { SITE_URL } from './site';
import { emailDocument } from './email-layout';
import { standardBody, STANDARD_SUBJECT, type ConfirmationCopy } from './confirmation-starter';
import { renderConfirmationBody, renderConfirmationSubject, type ConfirmationVars } from './confirmation-render';

const BCC_EMAIL = 'alex@thebirdhaus.org';

// e.g. "Saturday, August 15" — matches the RSVP confirmation's date format.
function formatShowDate(isoDate: string): string {
  return new Date(isoDate + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export type DonationEmailInput = {
  showTitle: string;
  showDate: string; // YYYY-MM-DD
  doorsTime?: string | null;
  showTime?: string | null;
  slug: string;
  quantity: number;
  amountCents: number;
  copy?: ConfirmationCopy;
};

// The donation confirmation (plain email shell, lib/email-layout): the standard
// text (lib/confirmation-starter) or the show's own.
export function renderDonationConfirmationEmail(input: DonationEmailInput): { subject: string; html: string; text: string } {
  const { showTitle, showDate, doorsTime, showTime, slug, quantity, amountCents, copy = {} } = input;
  const spots = quantity === 1 ? 'Your spot is' : `Your ${quantity} spots are`;

  const vars: ConfirmationVars = {
    text: {
      show: showTitle,
      date: formatShowDate(showDate),
      doors: doorsTime,
      music: showTime,
      amount: `$${(amountCents / 100).toFixed(amountCents % 100 === 0 ? 0 : 2)}`,
      'your spot is': spots,
    },
    buttons: { 'show button': { href: `${SITE_URL}/shows/${slug}`, label: 'Show details →', textLabel: 'Show details' } },
  };
  const template =
    copy.body?.trim() ||
    standardBody('donation', { note: copy.note, hasTimes: Boolean(doorsTime && showTime), hasTickets: true });
  const { html, text } = renderConfirmationBody(template, vars);
  return {
    subject: renderConfirmationSubject(copy.subject?.trim() || STANDARD_SUBJECT.donation, vars),
    html: emailDocument({ preheader: `${spots} locked in for ${showTitle}.`, body: html }),
    text,
  };
}

export async function sendTicketConfirmationEmail(opts: DonationEmailInput & { to: string }): Promise<void> {
  const from = emailFrom();
  if (!from) throw new Error('RESEND_FROM_EMAIL is not set');

  const { subject, html, text } = renderDonationConfirmationEmail(opts);
  const { error } = await getResendClient('ticket-confirmation').emails.send({
    from,
    to: opts.to,
    bcc: BCC_EMAIL,
    subject,
    html,
    text,
  });
  if (error) throw new Error(`Resend send failed: ${JSON.stringify(error)}`);
}
