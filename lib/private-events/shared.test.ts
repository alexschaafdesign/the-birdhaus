import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePrivateEvent } from './shared.ts';

test('validatePrivateEvent', () => {
  const good = { eventOn: '2026-12-12', name: ' Holiday party ', amountCents: 60000 };
  const r = validatePrivateEvent(good);
  assert.ok(r.ok);
  assert.deepEqual(r.value, { eventOn: '2026-12-12', name: 'Holiday party', amountCents: 60000, note: '' });
  assert.equal(validatePrivateEvent({ ...good, name: ' ' }).ok, false);
  assert.equal(validatePrivateEvent({ ...good, amountCents: 0 }).ok, false);
  assert.equal(validatePrivateEvent({ ...good, amountCents: 10.5 }).ok, false);
  assert.equal(validatePrivateEvent({ ...good, eventOn: 'Dec 12' }).ok, false);
  assert.equal(validatePrivateEvent({ ...good, eventOn: '2026-02-30' }).ok, false);
  assert.equal(validatePrivateEvent(null).ok, false);
});
