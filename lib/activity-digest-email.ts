// The house's RSVP + advance-ticket digest: what came in since the last one,
// grouped by show. Pure (no DB, no env), so it can be tested; lib/activity-digest
// gathers the data and sends it.

import { emailDocument, emailLink, emailList, emailP, emailTextFooter, escapeEmail } from './email-layout.ts';
import { SITE_URL } from './site.ts';

export const DIGEST_TIME_ZONE = 'America/Chicago';
export const DIGEST_HOURS = [10, 21];

// Vercel crons run in UTC with no DST, so vercel.json fires at both the summer
// and winter UTC hour for each send; only the one that lands on 10am/9pm here sends.
export function isDigestHour(now: Date): boolean {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: DIGEST_TIME_ZONE, hour: 'numeric', hourCycle: 'h23' }).format(now)
  );
  return DIGEST_HOURS.includes(hour);
}

export type DigestRsvp = { showId: number; name: string; email: string; guests: number; updated: boolean };
export type DigestPurchase = {
  showId: number;
  name: string | null; // from their RSVP, when there is one
  email: string | null;
  quantity: number;
  amountCents: number;
};
export type DigestShow = {
  id: number;
  title: string;
  date: string; // YYYY-MM-DD
  rsvpGuests: number; // running totals for the show
  ticketsSold: number;
};
export type DigestData = { shows: DigestShow[]; rsvps: DigestRsvp[]; purchases: DigestPurchase[] };

function plural(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? '' : 's'}`;
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

function showDate(iso: string): string {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function counts(rsvps: DigestRsvp[], purchases: DigestPurchase[]): string {
  const fresh = rsvps.filter((r) => !r.updated).length;
  const updated = rsvps.length - fresh;
  const tickets = purchases.reduce((n, p) => n + p.quantity, 0);
  const cents = purchases.reduce((n, p) => n + p.amountCents, 0);
  return [
    fresh && plural(fresh, 'new RSVP'),
    updated && plural(updated, 'updated RSVP'),
    tickets && `${plural(tickets, 'ticket')} (${money(cents)})`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Null when nothing came in: no email. */
export function renderActivityDigest(data: DigestData): { subject: string; html: string; text: string } | null {
  if (data.rsvps.length === 0 && data.purchases.length === 0) return null;

  const total = counts(data.rsvps, data.purchases);
  const html: string[] = [];
  const text: string[] = [];

  for (const show of data.shows) {
    const rsvps = data.rsvps.filter((r) => r.showId === show.id);
    const purchases = data.purchases.filter((p) => p.showId === show.id);
    if (rsvps.length === 0 && purchases.length === 0) continue;

    const url = `${SITE_URL}/admin/shows/${show.id}/rsvps`;
    const items = [
      ...purchases.map((p) => {
        const who = p.name ? `${p.name}${p.email ? ` (${p.email})` : ''}` : (p.email ?? 'No email given');
        return `${who}: bought ${plural(p.quantity, 'ticket')}, ${money(p.amountCents)}`;
      }),
      ...rsvps.map((r) => `${r.name} (${r.email}): ${r.updated ? 'updated RSVP, now' : 'RSVP for'} ${r.guests}`),
    ];
    const heading = `${show.title}, ${showDate(show.date)}`;
    const summary = counts(rsvps, purchases);
    const soFar = `Total so far: ${show.rsvpGuests} RSVP'd, ${plural(show.ticketsSold, 'ticket')} sold`;

    html.push(
      emailP(`<strong>${emailLink(url, escapeEmail(heading))}</strong><br>${escapeEmail(summary)}`, 'margin-bottom:4px;') +
        emailList(items.map(escapeEmail)) +
        emailP(escapeEmail(soFar), 'margin-bottom:24px;')
    );
    text.push([heading, summary, ...items.map((i) => `- ${i}`), soFar, url].join('\n'));
  }

  return {
    subject: `Birdhaus activity: ${total}`,
    html: emailDocument({ variant: 'admin', body: html.join('') }),
    text: text.join('\n\n') + emailTextFooter('admin'),
  };
}
