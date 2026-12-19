import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLead } from './lead-rules.ts';

const ok = {
  name: ' Tess Rivera ',
  project: 'The Cowbells',
  email: 'tess@example.com',
  phone: '(920) 555-0134',
  people: '4',
  genreLinks: 'garage pop · bandcamp.com/cowbells',
  frequency: 'weekly',
  preferredTimes: 'weeknights after 6',
  notes: 'Weekly, weeknights after 6',
};

test('a good lead is trimmed and typed', () => {
  const r = parseLead(ok);
  assert.ok(r.ok && 'value' in r);
  assert.equal(r.value.name, 'Tess Rivera');
  assert.equal(r.value.people, 4);
  assert.equal(r.value.frequency, 'weekly');
});

test('people is optional', () => {
  const r = parseLead({ ...ok, people: '' });
  assert.ok(r.ok && 'value' in r && r.value.people === null);
});

test('how often is optional now, but must be a known value if sent', () => {
  const r = parseLead({ ...ok, frequency: undefined });
  assert.ok(r.ok && 'value' in r && r.value.frequency === null);
  const blank = parseLead({ ...ok, frequency: '' });
  assert.ok(blank.ok && 'value' in blank && blank.value.frequency === null);
});

test('the honeypot marks spam without an error', () => {
  assert.deepEqual(parseLead({ ...ok, website: 'http://spam.example' }), { ok: true, spam: true });
});

test('required fields and limits', () => {
  const field = (body: unknown) => {
    const r = parseLead(body);
    return r.ok ? null : r.field;
  };
  assert.equal(field({ ...ok, name: '  ' }), 'name');
  assert.equal(field({ ...ok, email: 'nope' }), 'email');
  assert.equal(field({ ...ok, phone: undefined }), 'phone');
  assert.equal(field({ ...ok, phone: '  ' }), 'phone');
  assert.equal(field({ ...ok, phone: '555-0134' }), 'phone');
  assert.equal(field({ ...ok, phone: '+1 920.555.0134' }), null);
  assert.equal(field({ ...ok, frequency: 'daily' }), 'frequency');
  assert.equal(field({ ...ok, people: '0' }), 'people');
  assert.equal(field({ ...ok, people: '2.5' }), 'people');
  assert.equal(field({ ...ok, notes: 'x'.repeat(5001) }), 'notes');
  assert.equal(field({ ...ok, notes: '   ' }), 'notes');
  assert.equal(field({ ...ok, notes: undefined }), 'notes');
});

test('wants a tour only when the box is ticked', () => {
  const wants = (wantsTour: unknown) => {
    const r = parseLead({ ...ok, wantsTour });
    return r.ok && 'value' in r ? r.value.wantsTour : null;
  };
  assert.equal(wants(true), true);
  assert.equal(wants(false), false);
  assert.equal(wants(undefined), false);
  assert.equal(wants('true'), false); // the form sends a boolean
});
