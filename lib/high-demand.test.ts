import test from 'node:test';
import assert from 'node:assert/strict';
import { isHighDemand } from './high-demand.ts';
import { standardBody } from './confirmation-starter.ts';

test('high demand: capped, not sold out, RSVP guests at or over the cap', () => {
  assert.equal(isHighDemand({ limit: 50, effective: 22, rsvpGuests: 57 }), true);
  assert.equal(isHighDemand({ limit: 50, effective: 22, rsvpGuests: 50 }), true);
  assert.equal(isHighDemand({ limit: 50, effective: 22, rsvpGuests: 49 }), false);
  assert.equal(isHighDemand({ limit: 50, effective: 50, rsvpGuests: 80 }), false);
  assert.equal(isHighDemand({ limit: null, effective: 0, rsvpGuests: 500 }), false);
});

test('RSVP email: high-demand donate paragraph replaces the "rarely sell out" one', () => {
  const normal = standardBody('rsvp', { hasTimes: false, hasTickets: true });
  assert.ok(normal.includes('rare that we actually sell out'));
  const busy = standardBody('rsvp', { hasTimes: false, hasTickets: true, spotsLeft: 28 });
  assert.ok(busy.includes('more people have RSVP\'d for this show than we have room for'));
  assert.ok(busy.includes('**28 spots are still open online**:\n{donate button}'));
  assert.ok(!busy.includes('rare that we actually sell out'));
  const one = standardBody('rsvp', { hasTimes: false, hasTickets: true, spotsLeft: 1 });
  assert.ok(one.includes('**1 spot is still open online**'));
  const noTickets = standardBody('rsvp', { hasTimes: false, hasTickets: false, spotsLeft: 5 });
  assert.ok(!noTickets.includes('{donate button}'));
});
