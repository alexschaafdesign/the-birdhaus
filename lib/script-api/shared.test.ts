import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkScriptToken, isCalendarDate, toScriptShow } from './shared.ts';

test('checkScriptToken refuses everything when the token is unset', () => {
  assert.equal(checkScriptToken('Bearer abc', 'abc'), 'ok');
  assert.equal(checkScriptToken('Bearer abcd', 'abc'), 'denied');
  assert.equal(checkScriptToken('abc', 'abc'), 'denied');
  assert.equal(checkScriptToken(null, 'abc'), 'denied');
  for (const unset of [undefined, '', '  ']) {
    assert.equal(checkScriptToken('Bearer ', unset), 'unset');
    assert.equal(checkScriptToken('Bearer undefined', unset), 'unset');
  }
});

test('isCalendarDate takes real days only', () => {
  assert.ok(isCalendarDate('2026-11-14'));
  assert.ok(isCalendarDate('2028-02-29'));
  for (const bad of ['', '2026-02-30', '2026-13-01', '0000-01-01', '11/14/2026', '2026-11-14T00:00']) {
    assert.equal(isCalendarDate(bad), false, bad);
  }
});

// A show and band carrying fields that must never come out.
const show = {
  catalogueId: 'BH-261114b',
  date: '2026-11-14',
  title: 'Bird Dog · Los Güeys · Solo',
  series: [],
  bands: [
    { name: 'Bird Dog', bandId: 1, notes: 'private', instagram: 'x', bio: 'x' },
    { name: 'Los Güeys', bandId: 2 },
    { name: 'Solo' },
  ],
  share_token: 'secret',
};
const slugs = new Map([[1, 'bird-dog'], [2, 'los-gueys']]);

test('toScriptShow returns only the listed fields, same-day "b" set ids included', () => {
  assert.deepEqual(toScriptShow(show, 'past', slugs), {
    id: 'BH-261114b',
    date: '2026-11-14',
    title: 'Bird Dog · Los Güeys · Solo',
    folder: 'BH-261114b_bird-dog',
    seriesTag: null,
    status: 'past',
    bands: [
      { id: 'BH-261114b-1', name: 'Bird Dog', slug: 'bird-dog' },
      { id: 'BH-261114b-2', name: 'Los Güeys', slug: 'los-gueys' },
      { id: 'BH-261114b-3', name: 'Solo', slug: null },
    ],
  });
});

test('toScriptShow gives set starts as 24-hour times, null when unknown', () => {
  const starts = (list: Array<string | null | undefined>) =>
    toScriptShow(show, 'upcoming', slugs, list).bands.map((b) => b.setStart);
  assert.deepEqual(starts(['9:30pm', '8:00', 'TBA']), ['21:30', '20:00', null]);
  assert.deepEqual(starts(['12:15am', null, undefined]), ['00:15', null, null]);
});
