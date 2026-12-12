import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterRefund, allocateRefund, dueAt, isCleared, owedCents, prepayPrice, settledStatus } from './prepay.ts';

const RATES = { rateHourlyCents: 2000, ratePackages: [{ minutes: 180, cents: 5000 }] };
const b = (over = {}) => ({
  kind: 'rehearsal', status: 'confirmed', prepay: true, bandComped: false, paymentStatus: 'unpaid',
  priceCents: 5000, paidCents: 0, payWaivedAt: null as Date | null, ...over,
});

test('price: rate card, or the special rate', () => {
  assert.equal(prepayPrice(60, null, RATES), 2000);
  assert.equal(prepayPrice(120, null, RATES), 4000);
  assert.equal(prepayPrice(180, null, RATES), 5000);
  assert.equal(prepayPrice(180, 100, RATES), 100);
  assert.equal(prepayPrice(180, 0, RATES), 0);
});

test('due 48 hours before, or at the start when approved later', () => {
  const start = new Date('2027-01-10T18:00:00Z');
  assert.equal(dueAt(start, new Date('2027-01-01T00:00:00Z')).toISOString(), '2027-01-08T18:00:00.000Z');
  assert.equal(dueAt(start, new Date('2027-01-09T00:00:00Z')), start);
  assert.equal(dueAt(start, new Date('2027-01-08T18:00:00Z')), start);
});

test('owed: only confirmed, unpaid prepay sessions', () => {
  assert.equal(owedCents(b()), 5000);
  assert.equal(owedCents(b({ paidCents: 2000 })), 3000); // a paid hour moved to 3
  for (const over of [
    { prepay: false }, { bandComped: true }, { kind: 'tour' }, { status: 'pending' }, { status: 'cancelled' },
    { paymentStatus: 'paid' }, { paymentStatus: 'free' }, { paymentStatus: 'comped' }, { priceCents: 0 },
  ]) assert.equal(owedCents(b(over)), 0, JSON.stringify(over));
});

test('cleared: settled, or Alex let it stand', () => {
  assert.equal(isCleared(b()), false);
  assert.equal(isCleared(b({ payWaivedAt: new Date() })), true);
  assert.equal(isCleared(b({ paymentStatus: 'paid', paidCents: 5000 })), true);
  assert.equal(isCleared(b({ prepay: false, priceCents: 0 })), true); // the old way
});

test('settled status', () => {
  assert.equal(settledStatus(5000, 5000), 'paid');
  assert.equal(settledStatus(5000, 2000), 'unpaid');
  assert.equal(settledStatus(2000, 5000), 'paid');
  assert.equal(settledStatus(0, 0), 'unpaid');
});

test('refunds go to the right session, or nowhere', () => {
  const items = [
    { bookingId: 1, cancelled: false, leftCents: 5000 },
    { bookingId: 2, cancelled: true, leftCents: 5000 },
    { bookingId: 3, cancelled: false, leftCents: 2000 },
  ];
  assert.deepEqual(allocateRefund(items, 12000), items.map((i) => ({ bookingId: i.bookingId, cents: i.leftCents })));
  assert.deepEqual(allocateRefund(items, 5000), [{ bookingId: 2, cents: 5000 }]);
  assert.equal(allocateRefund(items, 2000), null); // not cancelled: can't tell
  assert.equal(allocateRefund(items, 13000), null);
  // Two cancelled ones refunded in one go.
  assert.deepEqual(allocateRefund([items[0], items[1], { ...items[2], cancelled: true }], 7000), [
    { bookingId: 2, cents: 5000 },
    { bookingId: 3, cents: 2000 },
  ]);
  assert.deepEqual(allocateRefund([items[0]], 1500), [{ bookingId: 1, cents: 1500 }]);
});

test('after a refund', () => {
  const paid = { status: 'confirmed', paymentStatus: 'paid', priceCents: 5000, paidCents: 5000 };
  assert.deepEqual(afterRefund(paid, 5000), { paidCents: 0, priceCents: 5000, paymentStatus: 'refunded' });
  assert.deepEqual(afterRefund(paid, 1000), { paidCents: 4000, priceCents: 4000, paymentStatus: 'paid' });
  // Paid twice: the second payment goes back, the session stays paid.
  assert.deepEqual(afterRefund({ ...paid, paidCents: 10000 }, 5000), { paidCents: 5000, priceCents: 5000, paymentStatus: 'paid' });
  assert.deepEqual(afterRefund({ ...paid, paymentStatus: 'free' }, 5000), { paidCents: 0, priceCents: 5000, paymentStatus: 'free' });
});
