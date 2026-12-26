import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicShowsIcs, type PublicFeedShow } from './public-shows-ics.ts';

const show = (over: Partial<PublicFeedShow> = {}): PublicFeedShow => ({
  catalogueId: 'BH-270107',
  title: 'Radiator Girl 1',
  date: '2027-01-07',
  doorsTime: '7:00pm',
  ...over,
});
const noWarn = (m: string) => assert.fail(`unexpected warning: ${m}`);

test('winter show: doors to 11pm Central (UTC-6)', () => {
  const ics = buildPublicShowsIcs([show()], { warn: noWarn });
  assert.match(ics, /UID:BH-270107\r\n/);
  assert.match(ics, /DTSTART:20270108T010000Z\r\nDTEND:20270108T050000Z\r\nSUMMARY:Radiator Girl 1\r\n/);
});

test('daylight saving: summer is UTC-5, and both changeover nights are right', () => {
  const times = (date: string) =>
    [...buildPublicShowsIcs([show({ date })], { warn: noWarn }).matchAll(/DT(?:START|END):(\S+)/g)].map((m) => m[1]);
  assert.deepEqual(times('2027-07-10'), ['20270711T000000Z', '20270711T040000Z']);
  assert.deepEqual(times('2027-03-13'), ['20270314T010000Z', '20270314T050000Z']); // night before
  assert.deepEqual(times('2027-03-14'), ['20270315T000000Z', '20270315T040000Z']); // clocks went forward
  assert.deepEqual(times('2027-11-06'), ['20271107T000000Z', '20271107T040000Z']); // night before
  assert.deepEqual(times('2027-11-07'), ['20271108T010000Z', '20271108T050000Z']); // clocks went back
});

test('ends at 11pm whatever time doors are', () => {
  const ics = buildPublicShowsIcs([show({ doorsTime: '12:00pm' })], { warn: noWarn });
  assert.match(ics, /DTSTART:20270107T180000Z\r\nDTEND:20270108T050000Z/);
});

test('no usable doors time: left out, with a warning', () => {
  const warnings: string[] = [];
  const ics = buildPublicShowsIcs(
    [show({ doorsTime: null }), show({ catalogueId: 'BH-270108', doorsTime: 'TBD' }), show({ catalogueId: 'BH-270109' })],
    { warn: (m) => warnings.push(m) },
  );
  assert.deepEqual([...ics.matchAll(/UID:(\S+)/g)].map((m) => m[1]), ['BH-270109']);
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /BH-270107.*no doors time/);
  assert.match(warnings[1], /BH-270108.*TBD/);
});
