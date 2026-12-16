import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkScriptToken, isCalendarDate, parseTimestamp, toScriptShow } from './shared.ts';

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

test('parseTimestamp wants a real time with its timezone', () => {
  assert.equal(parseTimestamp('2026-12-06T22:09:00Z'), '2026-12-06T22:09:00.000Z');
  assert.equal(parseTimestamp('2026-12-06T16:09:00.123456-06:00'), '2026-12-06T22:09:00.123Z');
  for (const bad of ['', '2026-12-06', '2026-12-06T22:09:00', '2026-02-30T00:00:00Z', '2026-12-06T25:00:00Z', '1796000000']) {
    assert.equal(parseTimestamp(bad), null, bad);
  }
});

// A show and band carrying fields that must never come out.
const show = {
  id: '57',
  updatedAt: new Date('2026-11-15T11:00:00Z'),
  flyer: 'https://images.thebirdhaus.org/flyers/82%20Minneapolis%20.png',
  photos: [
    { url: 'https://images.thebirdhaus.org/photos/1788-f80a.jpg', photographerId: 2 },
    { url: 'https://res.cloudinary.com/x/image/upload/v1/IMG_7246.JPG', photographerId: null },
  ],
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
    show_id: 57,
    id: 'BH-261114b',
    date: '2026-11-14',
    title: 'Bird Dog · Los Güeys · Solo',
    folder: 'BH-261114b_bird-dog',
    series_tag: null,
    status: 'past',
    updated_at: '2026-11-15T11:00:00.000Z',
    bands: [
      { id: 'BH-261114b-1', name: 'Bird Dog', slug: 'bird-dog' },
      { id: 'BH-261114b-2', name: 'Los Güeys', slug: 'los-gueys' },
      { id: 'BH-261114b-3', name: 'Solo', slug: null },
    ],
    files: [
      { kind: 'flyer', key: 'flyers/82 Minneapolis .png', filename: '82 Minneapolis .png', type: 'image/png', url: show.flyer },
      { kind: 'photo', key: 'photos/1788-f80a.jpg', filename: '1788-f80a.jpg', type: 'image/jpeg', url: show.photos[0].url },
      { kind: 'photo', key: null, filename: 'IMG_7246.JPG', type: 'image/jpeg', url: show.photos[1].url },
    ],
  });
});

test('toScriptShow gives set starts as 24-hour times, null when unknown', () => {
  const starts = (list: Array<string | null | undefined>) =>
    toScriptShow(show, 'upcoming', slugs, list).bands.map((b) => b.set_start);
  assert.deepEqual(starts(['9:30pm', '8:00', 'TBA']), ['21:30', '20:00', null]);
  assert.deepEqual(starts(['12:15am', null, undefined]), ['00:15', null, null]);
});
