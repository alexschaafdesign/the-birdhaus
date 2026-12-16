import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextLabel, validateSonghaus } from './shared.ts';

test('validateSonghaus', () => {
  const r = validateSonghaus({ receivedOn: '2026-11-14', label: ' SAD-006 ', amountCents: 12000 });
  assert.ok(r.ok);
  assert.deepEqual(r.value, { receivedOn: '2026-11-14', label: 'SAD-006', amountCents: 12000, note: '' });
  assert.equal(validateSonghaus({ receivedOn: '2026-11-14', label: '', amountCents: 12000 }).ok, false);
  assert.equal(validateSonghaus({ receivedOn: '2026-11-14', label: 'SAD-006', amountCents: 0 }).ok, false);
  assert.equal(validateSonghaus({ receivedOn: 'Nov 14', label: 'SAD-006', amountCents: 100 }).ok, false);
});

test('nextLabel', () => {
  assert.equal(nextLabel('SAD-006'), 'SAD-007');
  assert.equal(nextLabel('sad009'), 'SAD010');
  assert.equal(nextLabel('Holiday show'), '');
  assert.equal(nextLabel(undefined), '');
});
