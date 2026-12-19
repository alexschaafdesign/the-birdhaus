import test from 'node:test';
import assert from 'node:assert/strict';
import { rsvpIdFromOrderReference, rsvpOrderReference, signRsvpRef, verifyRsvpRef } from './rsvp-ref.ts';
import { blastTicketLink } from './rsvp-blast.ts';

const SECRET = 'test-secret';

test('a signed RSVP ref round-trips', () => {
  const ref = signRsvpRef({ rsvpId: 412, showId: 118 }, SECRET);
  assert.deepEqual(verifyRsvpRef(ref, SECRET), { rsvpId: 412, showId: 118 });
});

test('a tampered, foreign or garbage ref is refused', () => {
  const ref = signRsvpRef({ rsvpId: 412, showId: 118 }, SECRET);
  const [, show, sig] = ref.split('.');
  assert.equal(verifyRsvpRef(`413.${show}.${sig}`, SECRET), null);
  assert.equal(verifyRsvpRef(ref, 'other-secret'), null);
  for (const bad of [null, undefined, '', 'x', '1.2', '1.2.short', `${ref}.extra`]) {
    assert.equal(verifyRsvpRef(bad, SECRET), null);
  }
});

test('order reference: rsvp:<id>, under Square\'s 40 chars, and back', () => {
  const r = rsvpOrderReference(123456789012);
  assert.ok(r.length <= 40);
  assert.equal(rsvpIdFromOrderReference(r), 123456789012);
  assert.equal(rsvpIdFromOrderReference(null), null);
  assert.equal(rsvpIdFromOrderReference('rsvp:'), null);
  assert.equal(rsvpIdFromOrderReference('order-77'), null);
});

test('emailed /tickets links carry qty and the ref; other links stay as they are', () => {
  const ref = signRsvpRef({ rsvpId: 5, showId: 9 }, SECRET);
  assert.equal(blastTicketLink('https://x.test/shows/a/tickets', 2, ref), `https://x.test/shows/a/tickets?qty=2&r=${ref}`);
  assert.equal(blastTicketLink('https://x.test/shows/a/tickets', 1, ref), `https://x.test/shows/a/tickets?r=${ref}`);
  assert.equal(blastTicketLink('https://square.link/u/abc', 2, ref), 'https://square.link/u/abc');
});
