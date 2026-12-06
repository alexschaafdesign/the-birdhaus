import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hoursLabel,
  kindsLabel,
  owedCents,
  parseDollars,
  parseHours,
  projectLabel,
  validatePayWork,
  validatePayment,
  validateProject,
  validateWork,
} from './shared.ts';

test('owed: fee less paid, never negative, null with no fee', () => {
  assert.equal(owedCents({ feeCents: 50000, paidCents: 20000 }), 30000);
  assert.equal(owedCents({ feeCents: 50000, paidCents: 60000 }), 0);
  assert.equal(owedCents({ feeCents: null, paidCents: 20000 }), null);
});

test('validateProject: needs an artist, keeps kinds in order, fee optional', () => {
  assert.equal(validateProject({ artist: '  ' }).ok, false);
  const r = validateProject({ artist: ' Yellow Ostrich ', kinds: ['mixing', 'recording'], feeCents: '' });
  assert.ok(r.ok);
  assert.deepEqual(r.value, { artist: 'Yellow Ostrich', title: '', kinds: ['recording', 'mixing'], feeCents: null, status: 'active', notes: '' });
  assert.equal(validateProject({ artist: 'A', kinds: ['dj'] }).ok, false);
  assert.equal(validateProject({ artist: 'A', feeCents: -5 }).ok, false);
  assert.equal(validateProject({ artist: 'A', feeCents: 12.5 }).ok, false);
  const done = validateProject({ artist: 'A', status: 'done', feeCents: 80000 });
  assert.ok(done.ok && done.value.status === 'done' && done.value.feeCents === 80000);
});

test('validatePayment', () => {
  assert.ok(validatePayment({ receivedOn: '2027-01-05', amountCents: 25000, method: 'venmo' }, 3).ok);
  assert.equal(validatePayment({ receivedOn: '2027-1-5', amountCents: 25000 }, 3).ok, false);
  assert.equal(validatePayment({ receivedOn: '2027-01-05', amountCents: 0 }, 3).ok, false);
  assert.equal(validatePayment({ receivedOn: '2027-01-05', amountCents: 100, method: 'bitcoin' }, 3).ok, false);
});

test('labels and dollars', () => {
  assert.equal(kindsLabel(['recording', 'mixing']), 'Recording, Mixing');
  assert.equal(projectLabel({ artist: 'Dosh', title: '' }), 'Dosh');
  assert.equal(projectLabel({ artist: 'Dosh', title: 'LP mix' }), 'Dosh · LP mix');
  assert.equal(parseDollars('$1,250.50'), 125050);
  assert.equal(parseDollars('12.345'), null);
});

test('owed: logged sessions add to the fee; null only with neither', () => {
  assert.equal(owedCents({ feeCents: null, paidCents: 0, billedCents: 0 }), null);
  assert.equal(owedCents({ feeCents: null, paidCents: 15000, billedCents: 40000 }), 25000);
  assert.equal(owedCents({ feeCents: 50000, paidCents: 50000, billedCents: 10000 }), 10000);
  assert.equal(owedCents({ feeCents: null, paidCents: 50000, billedCents: 40000 }), 0);
});

test('validateWork: date, hours over 0 (2 places), owed may be $0', () => {
  const r = validateWork({ workedOn: '2026-12-03', hours: 2.5, amountCents: 12500, note: ' drums ' }, 4);
  assert.ok(r.ok);
  assert.deepEqual(r.value, { projectId: 4, workedOn: '2026-12-03', hours: 2.5, amountCents: 12500, note: 'drums' });
  assert.ok(validateWork({ workedOn: '2026-12-03', hours: 1, amountCents: 0 }, 4).ok);
  assert.equal(validateWork({ workedOn: '2026-12-03', hours: 0, amountCents: 100 }, 4).ok, false);
  assert.equal(validateWork({ workedOn: '2026-12-03', hours: 101, amountCents: 100 }, 4).ok, false);
  assert.equal(validateWork({ workedOn: '12/3', hours: 1, amountCents: 100 }, 4).ok, false);
  assert.equal(validateWork({ workedOn: '2026-12-03', hours: 1, amountCents: 1.5 }, 4).ok, false);
});

test('validatePayWork: needs session ids, dedupes them', () => {
  const r = validatePayWork({ workIds: [3, 3, 5], receivedOn: '2026-12-05', method: 'cash' });
  assert.ok(r.ok && r.value.workIds.join() === '3,5');
  assert.equal(validatePayWork({ workIds: [], receivedOn: '2026-12-05' }).ok, false);
  assert.equal(validatePayWork({ workIds: ['3'], receivedOn: '2026-12-05' }).ok, false);
  assert.equal(validatePayWork({ workIds: [3], receivedOn: '2026-12-05', method: 'zelle' }).ok, false);
});

test('hours', () => {
  assert.equal(parseHours('2.5'), 2.5);
  assert.equal(parseHours('0'), null);
  assert.equal(parseHours('3h'), null);
  assert.equal(hoursLabel(4), '4 hr');
  assert.equal(hoursLabel(1.25), '1.25 hr');
});
