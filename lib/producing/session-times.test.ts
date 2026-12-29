import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionBody, sessionFields, sessionWhen } from './session-times.ts';

const now = new Date('2026-12-28T18:00:00Z');

test('a timed session: Chicago wall time, in winter and summer', () => {
  const winter = sessionFields(new Date('2026-12-03T18:00:00Z'), new Date('2026-12-04T00:30:00Z'));
  assert.deepEqual(winter, { date: '2026-12-03', through: '2026-12-03', allDay: false, from: '12:00', to: '18:30' });
  assert.equal(sessionFields(new Date('2026-07-03T17:00:00Z'), new Date('2026-07-03T20:00:00Z')).from, '12:00');
  assert.deepEqual(sessionBody(winter), { fromDate: '2026-12-03', toDate: '2026-12-03', allDay: false, fromTime: '12:00', toTime: '18:30' });
});

test('to midnight ends on the next day', () => {
  const f = sessionFields(new Date('2026-12-04T00:00:00Z'), new Date('2026-12-04T06:00:00Z'));
  assert.deepEqual([f.date, f.from, f.to, f.allDay], ['2026-12-03', '18:00', '00:00', false]);
  assert.equal(sessionBody(f).toDate, '2026-12-04');
});

test('all day, one day or several, across a clock change', () => {
  const one = sessionFields(new Date('2026-12-03T06:00:00Z'), new Date('2026-12-04T06:00:00Z'));
  assert.deepEqual([one.date, one.through, one.allDay], ['2026-12-03', '2026-12-03', true]);
  // Sun 14 Mar 2027 is 23 hours long.
  const f = sessionFields(new Date('2027-03-13T06:00:00Z'), new Date('2027-03-15T05:00:00Z'));
  assert.deepEqual([f.date, f.through, f.allDay], ['2027-03-13', '2027-03-14', true]);
  assert.deepEqual(sessionBody(f), { fromDate: '2027-03-13', toDate: '2027-03-14', allDay: true });
  assert.equal(sessionBody({ ...f, through: '2027-03-01' }).toDate, '2027-03-13');
});

test('how a session reads', () => {
  assert.equal(sessionWhen(new Date('2026-12-03T18:00:00Z'), new Date('2026-12-04T00:00:00Z'), now), 'Thu 3 Dec, 12–6pm');
  assert.equal(sessionWhen(new Date('2026-12-03T06:00:00Z'), new Date('2026-12-04T06:00:00Z'), now), 'Thu 3 Dec, all day');
  assert.equal(sessionWhen(new Date('2027-01-05T06:00:00Z'), new Date('2027-01-07T06:00:00Z'), now), 'Tue 5 Jan – Wed 6 Jan 2027, all day');
});
