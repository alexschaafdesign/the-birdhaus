import test from 'node:test';
import assert from 'node:assert/strict';
import { isDigestHour, renderActivityDigest } from './activity-digest-email.ts';

test('each send fires exactly once a day, winter and summer', () => {
  for (const day of ['2027-01-07', '2027-07-07', '2027-03-14', '2027-11-07']) {
    const sent = [2, 3, 15, 16].filter((h) => isDigestHour(new Date(`${day}T${String(h).padStart(2, '0')}:00:20Z`)));
    assert.equal(sent.length, 2, day);
  }
  assert.ok(isDigestHour(new Date('2027-01-07T16:00:00Z')));
  assert.ok(isDigestHour(new Date('2027-07-07T15:00:00Z')));
});

test('nothing new: no email', () => {
  assert.equal(renderActivityDigest({ shows: [], rsvps: [], purchases: [] }), null);
});

test('groups by show, escapes names, counts tickets and updates', () => {
  const email = renderActivityDigest({
    shows: [
      { id: 1, title: 'A & B', date: '2027-01-07', rsvpGuests: 12, ticketsSold: 5 },
      { id: 2, title: 'Later', date: '2027-02-01', rsvpGuests: 1, ticketsSold: 0 },
    ],
    rsvps: [
      { showId: 1, name: '<b>Sam</b>', email: 's@x.test', guests: 2, updated: false },
      { showId: 2, name: 'Lee', email: 'l@x.test', guests: 1, updated: true },
    ],
    purchases: [{ showId: 1, name: 'Sam', email: 's@x.test', quantity: 2, amountCents: 4050 }],
  });
  assert.ok(email);
  assert.equal(email.subject, 'Birdhaus activity: 1 new RSVP, 1 updated RSVP, 2 tickets ($40.50)');
  assert.ok(email.html.includes('A &amp; B, Thu, Jan 7'));
  assert.ok(email.html.includes('&lt;b&gt;Sam'));
  assert.ok(!email.html.includes('<b>Sam'));
  assert.ok(email.text.includes('Lee (l@x.test): updated RSVP, now 1'));
  assert.ok(email.text.includes("Total so far: 12 RSVP'd, 5 tickets sold"));
});
