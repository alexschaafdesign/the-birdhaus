import assert from 'node:assert/strict';
import { test } from 'node:test';
import { channelFromOrderReference, doorTierOrder, isDoorMode, isDoorNight } from './door-mode.ts';
import { rsvpIdFromOrderReference, rsvpOrderReference } from './rsvp-ref.ts';

test('door night: midnight on the show date until 6am the next morning, Central', () => {
  const on = (iso: string) => isDoorNight('2027-01-09', new Date(iso)); // CST, UTC-6
  assert.equal(on('2027-01-09T05:59:59Z'), false); // 11:59pm the night before
  assert.equal(on('2027-01-09T06:00:00Z'), true);
  assert.equal(on('2027-01-10T02:00:00Z'), true); // 8pm, already tomorrow in UTC
  assert.equal(on('2027-01-10T07:30:00Z'), true); // 1:30am
  assert.equal(on('2027-01-10T11:59:59Z'), true);
  assert.equal(on('2027-01-10T12:00:00Z'), false); // 6am
});

test('door night across DST changes still ends at 6am local', () => {
  // Spring forward during the night of Mar 13-14, 2027.
  const spring = (iso: string) => isDoorNight('2027-03-13', new Date(iso));
  assert.equal(spring('2027-03-13T06:00:00Z'), true);
  assert.equal(spring('2027-03-14T10:59:59Z'), true); // 5:59am CDT
  assert.equal(spring('2027-03-14T11:00:00Z'), false);
  // Fall back during the night of Nov 6-7, 2027.
  const fall = (iso: string) => isDoorNight('2027-11-06', new Date(iso));
  assert.equal(fall('2027-11-06T04:59:59Z'), false);
  assert.equal(fall('2027-11-06T05:00:00Z'), true); // midnight CDT
  assert.equal(fall('2027-11-07T11:59:59Z'), true); // 5:59am CST
  assert.equal(fall('2027-11-07T12:00:00Z'), false);
});

test('door night over a month and year end', () => {
  assert.equal(isDoorNight('2026-12-31', new Date('2027-01-01T08:00:00Z')), true);
});

test('door mode needs ?door=1 and the night', () => {
  const night = new Date('2027-01-10T02:00:00Z');
  assert.equal(isDoorMode('1', '2027-01-09', night), true);
  assert.equal(isDoorMode(undefined, '2027-01-09', night), false);
  assert.equal(isDoorMode('yes', '2027-01-09', night), false);
  assert.equal(isDoorMode('1', '2027-01-16', night), false);
});

test('order references: door and RSVP never mix', () => {
  assert.equal(channelFromOrderReference('door'), 'door');
  assert.equal(channelFromOrderReference(rsvpOrderReference(12)), 'advance');
  assert.equal(channelFromOrderReference(null), 'advance');
  assert.equal(rsvpIdFromOrderReference('door'), null);
});

test('$20 comes first', () => {
  const tiers = [1000, 2000, 3000].map((amountCents) => ({ amountCents }));
  assert.deepEqual(doorTierOrder(tiers).map((t) => t.amountCents), [2000, 1000, 3000]);
  assert.deepEqual(doorTierOrder([{ amountCents: 1500 }]), [{ amountCents: 1500 }]);
});
