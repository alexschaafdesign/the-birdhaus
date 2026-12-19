import test from 'node:test';
import assert from 'node:assert/strict';
import { BLAST_BUTTON_LABEL, blastTicketLink, renderRsvpBlast } from './rsvp-blast.ts';
import { nonBuyerTemplate } from './rsvp-blast-template.ts';

const LINK = 'https://www.thebirdhaus.org/shows/abr/tickets?qty=2';

test('blastTicketLink: absolute, party size only on our own /tickets page', () => {
  assert.equal(blastTicketLink(null), null);
  assert.match(blastTicketLink('/shows/abr/tickets', 3) ?? '', /^https?:\/\/.+\/shows\/abr\/tickets\?qty=3$/);
  assert.equal(blastTicketLink('https://x.test/shows/abr/tickets', 1), 'https://x.test/shows/abr/tickets');
  assert.equal(blastTicketLink('https://square.link/u/abc', 4), 'https://square.link/u/abc');
});

test('{link} alone on a line is the donate button; in a sentence, a plain link', () => {
  const { html, text } = renderRsvpBlast('Sam Lee', 'Hi {name},\n\n{link}\n\nOr here: {link} & thanks', { link: LINK });
  assert.ok(html.includes(`>${BLAST_BUTTON_LABEL}</a>`));
  assert.ok(html.includes(`Or here: <a href="${LINK.replace(/&/g, '&amp;')}">`));
  assert.ok(html.includes('&amp; thanks'));
  assert.ok(text.startsWith(`Hi Sam,\n\n${BLAST_BUTTON_LABEL}: ${LINK}\n\nOr here: ${LINK} & thanks`));
});

test('non-buyers get a button at the end only when {link} is not used', () => {
  const plain = renderRsvpBlast('Sam', 'Please donate.', { link: LINK, button: true });
  assert.equal(plain.html.split(BLAST_BUTTON_LABEL).length - 1, 1);
  assert.ok(plain.text.includes(`Please donate.\n\n${BLAST_BUTTON_LABEL}: ${LINK}`));

  const placed = renderRsvpBlast('Sam', 'x\n\n{link}', { link: LINK, button: true });
  assert.equal(placed.html.split(BLAST_BUTTON_LABEL).length - 1, 1);

  const all = renderRsvpBlast('Sam', 'Reminder.', { link: LINK, button: false });
  assert.ok(!all.html.includes(BLAST_BUTTON_LABEL));
});

test('template: over-capacity wording, numbers, and {link} on its own line', () => {
  const { subject, message } = nonBuyerTemplate({
    showTitle: 'Ambient Book Rave', showDate: '2027-01-16', rsvpGuests: 57, cap: 50, counted: 22,
  });
  assert.equal(subject, 'Ambient Book Rave: donate in advance to guarantee your spot');
  assert.ok(message.startsWith("Hi {name},\n\nYou RSVP'd to Ambient Book Rave at the Birdhaus on Saturday, January 16"));
  assert.ok(message.includes('57 RSVP\'d for 50 spots'));
  assert.ok(message.includes('28 spots are still open online'));
  assert.ok(message.includes('\n\n{link}\n\n'));
  assert.ok(message.includes('Once advance donations reach 50'));
});

test('template: under the cap and uncapped', () => {
  const under = nonBuyerTemplate({ showTitle: 'X', showDate: '2027-01-16', rsvpGuests: 10, cap: 50, counted: 49 });
  assert.ok(!under.message.includes('More people'));
  assert.ok(under.message.includes('1 spot is still open'));
  const open = nonBuyerTemplate({ showTitle: 'X', showDate: '2027-01-16', rsvpGuests: 10, cap: null, counted: 0 });
  assert.ok(!open.message.includes('sold out'));
  assert.ok(open.message.includes('\n\n{link}\n\n'));
});
