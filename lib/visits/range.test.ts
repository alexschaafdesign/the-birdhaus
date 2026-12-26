import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, bucketDays, parseRange } from './range.ts';

test('ranges fall back to 30 days', () => {
  assert.equal(parseRange('7'), 7);
  assert.equal(parseRange('8'), 30);
  assert.equal(parseRange(undefined), 30);
});

test('days cross months, years and DST', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-14', 1), '2027-03-15');
});

test('empty days are filled and weeks add up', () => {
  const rows = [
    { day: '2027-01-01', visitors: 2, views: 5 },
    { day: '2027-01-08', visitors: 3, views: 4 },
  ];
  assert.equal(bucketDays(rows, '2027-01-01', '2027-01-08', 1).length, 8);
  assert.deepEqual(bucketDays(rows, '2027-01-01', '2027-01-08', 7), [
    { from: '2027-01-01', to: '2027-01-07', visitors: 2, views: 5 },
    { from: '2027-01-08', to: '2027-01-08', visitors: 3, views: 4 },
  ]);
});
