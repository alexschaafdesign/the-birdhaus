// Renders the admin's RSVP blast (RSVPs tab → Email all RSVPs / Email
// non-buyers). Kept free of DB and Resend imports so it can be unit-tested.
//
// The message is plain text: blank lines are paragraphs, single newlines line
// breaks. `{name}` (any case) becomes the recipient's first name (or "there");
// `{link}` becomes the show's donate page, opened at that person's party size:
// on a line of its own it's a "Donate to lock in your spot" button, inside a
// sentence a plain link. Non-buyer emails end with that button, unless the
// message already places the link itself with {link}.

import { emailButton, emailDocument, emailLink, emailP, emailTextFooter, escapeEmail } from './email-layout.ts';
import { splitName } from './name.ts';
import { SITE_URL } from './site.ts';

export const BLAST_BUTTON_LABEL = 'Donate to lock in your spot';

const LINK_TOKEN = /\{link\}/gi;

export function hasLinkToken(text: string): boolean {
  return /\{link\}/i.test(text);
}

// A show's ticket link as an email needs it: absolute (off production
// lib/staging may have made it a relative path). Our own /tickets page opens at
// the person's party size and carries their signed RSVP reference
// (lib/rsvp-ref) on to checkout; any other link is left as it is.
export function blastTicketLink(
  ticketUrl: string | null | undefined,
  guests = 1,
  ref: string | null = null,
): string | null {
  if (!ticketUrl) return null;
  const abs = ticketUrl.startsWith('/') ? `${SITE_URL}${ticketUrl}` : ticketUrl;
  if (!/\/tickets\/?$/.test(abs)) return abs;
  const params = [guests > 1 ? `qty=${guests}` : null, ref ? `r=${encodeURIComponent(ref)}` : null].filter(Boolean);
  return params.length > 0 ? `${abs}?${params.join('&')}` : abs;
}

export function renderRsvpBlast(
  name: string,
  bodyText: string,
  // `link`: this person's donate link (null when the show has none).
  // `button`: end with a donate button when the message has no {link}.
  { link = null, button = false }: { link?: string | null; button?: boolean } = {},
): { html: string; text: string } {
  const firstName = splitName(name).firstName || 'there';
  const personalized = bodyText.replace(/\{name\}/gi, firstName);
  const inline = hasLinkToken(personalized);
  const addButton = Boolean(link && button && !inline);

  // escapeEmail leaves braces alone, so the {link} token survives escaping and
  // is swapped for an anchor afterwards.
  const linkHtml = link ? emailLink(link, escapeEmail(link)) : '';
  const paragraphs = escapeEmail(personalized)
    .split(/\n{2,}/)
    .map((paragraph) =>
      link && /^\s*\{link\}\s*$/i.test(paragraph)
        ? emailButton(link, BLAST_BUTTON_LABEL)
        : emailP(paragraph.replace(LINK_TOKEN, linkHtml).replace(/\n/g, '<br>')),
    )
    .join('');
  const html = paragraphs + (addButton && link ? emailButton(link, BLAST_BUTTON_LABEL) : '');

  let text = personalized
    .split(/(\n{2,})/)
    .map((part) => (link && /^\s*\{link\}\s*$/i.test(part) ? `${BLAST_BUTTON_LABEL}: ${link}` : part))
    .join('')
    .replace(LINK_TOKEN, link ?? '');
  if (addButton && link) text += `\n\n${BLAST_BUTTON_LABEL}: ${link}`;
  return { html: emailDocument({ body: html }), text: text + emailTextFooter() };
}
