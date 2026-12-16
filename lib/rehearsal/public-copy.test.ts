import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WHY, whyPoints } from './public-copy.ts';

test('whyPoints splits "Heading — detail" on an em dash, en dash or spaced hyphen', () => {
  assert.deepEqual(whyPoints('Loud — no neighbours\nCheap – sliding scale\n- Close - by the bus\nJust a heading\n\n'), [
    { heading: 'Loud', detail: 'No neighbours' },
    { heading: 'Cheap', detail: 'Sliding scale' },
    { heading: 'Close', detail: 'By the bus' },
    { heading: 'Just a heading', detail: '' },
  ]);
});

test('whyPoints keeps hyphenated words whole', () => {
  assert.deepEqual(whyPoints('Every-other-week bookings — fine'), [
    { heading: 'Every-other-week bookings', detail: 'Fine' },
  ]);
});

test('the built-in points all have a heading and a detail', () => {
  const pts = whyPoints(DEFAULT_WHY);
  assert.equal(pts.length, 4);
  for (const p of pts) assert.ok(p.heading && p.detail);
});
