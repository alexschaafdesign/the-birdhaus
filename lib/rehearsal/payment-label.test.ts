import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandPaymentLabel } from './payment-label.ts';

const now = new Date('2026-12-12T18:00:00Z');
const label = (paymentStatus: string, over: { start?: string; noCharge?: boolean; willBeFree?: number[] } = {}) =>
  bandPaymentLabel(
    { id: 1, startsAt: new Date(over.start ?? '2026-12-01T18:00:00Z'), paymentStatus },
    { noCharge: over.noCharge ?? false, willBeFree: over.willBeFree ?? [], now },
  ).text;

test('what a band sees for each payment status', () => {
  assert.equal(label('paid'), 'Paid');
  assert.equal(label('free'), 'Free session');
  assert.equal(label('comped'), 'No charge');
  assert.equal(label('unpaid'), 'Not paid yet');
  assert.equal(label('unpaid', { start: '2026-12-20T18:00:00Z' }), 'To pay');
  assert.equal(label('unpaid', { willBeFree: [1] }), 'Free once the 3 before it are paid');
  assert.equal(label('unpaid', { noCharge: true }), 'No charge');
});

test('a saved price reads the same before and after the session', () => {
  for (const startsAt of ['2026-12-13T18:00:00Z', '2026-12-11T18:00:00Z']) {
    assert.deepEqual(
      bandPaymentLabel(
        { id: 1, startsAt: new Date(startsAt), paymentStatus: 'unpaid', owedCents: 5000 },
        { noCharge: false, willBeFree: [], now },
      ),
      { text: '$50 to pay', tone: 'quiet' },
    );
  }
});
