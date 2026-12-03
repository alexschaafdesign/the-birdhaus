import { test } from 'node:test';
import assert from 'node:assert/strict';
import { to12h, to24h, freshCutsTag, isFreshCuts } from './catalogue.ts';

test('to12h shows times the standard way, dropping :00', () => {
  assert.equal(to12h('7pm'), '7PM');
  assert.equal(to12h('7:00pm'), '7PM');
  assert.equal(to12h('7:30 PM'), '7:30PM');
  assert.equal(to12h('12:15am'), '12:15AM');
  assert.equal(to12h('12pm'), '12PM');
});

test('to12h reads a time with no am/pm as the evening (1-5 as after midnight)', () => {
  assert.equal(to12h('19:00'), '7PM');
  assert.equal(to12h('21:30'), '9:30PM');
  assert.equal(to12h('7:30'), '7:30PM');
  assert.equal(to12h('1:15'), '1:15AM');
  assert.equal(to12h('00:30'), '12:30AM');
});

test('to12h leaves what it cannot parse alone', () => {
  assert.equal(to12h(undefined), null);
  assert.equal(to12h('TBA'), 'TBA');
  assert.equal(to12h('25:00'), '25:00');
});

test('to24h still gives the sortable form', () => {
  assert.equal(to24h('9:30pm'), '21:30');
  assert.equal(to24h('7pm'), '19:00');
});

test('billedName prefers the show billing, else the band name', async () => {
  const { billedName } = await import('./catalogue.ts');
  assert.equal(billedName('Plain'), 'Plain');
  assert.equal(billedName({ name: 'Yellow Ostrich' }), 'Yellow Ostrich');
  assert.equal(billedName({ name: 'Yellow Ostrich', billedAs: '  ' }), 'Yellow Ostrich');
  assert.equal(
    billedName({ name: 'Yellow Ostrich', billedAs: 'Alex Schaaf (Yellow Ostrich)' }),
    'Alex Schaaf (Yellow Ostrich)'
  );
});

test('namedTitle keeps a real title and drops the auto lineup one', async () => {
  const { namedTitle } = await import('./catalogue.ts');
  const bands = [{ name: 'Yellow Ostrich', billedAs: 'Alex Schaaf (Yellow Ostrich)' }, { name: 'Ghosting Merit' }];
  const show = (title: string) => ({ title, bands }) as unknown as Parameters<typeof namedTitle>[0];
  assert.equal(namedTitle(show('FRESH CUTS XI')), 'FRESH CUTS XI');
  assert.equal(namedTitle(show('Yellow Ostrich and Ghosting Merit')), null);
  assert.equal(namedTitle(show('Alex Schaaf (Yellow Ostrich) and Ghosting Merit')), null);
  assert.equal(namedTitle(show('Alex Schaaf (Yellow Ostrich) · Ghosting Merit')), null);
  assert.equal(namedTitle(show('')), null);
});

test('lineupTitle joins with dots; the old comma-and form still counts as the lineup', async () => {
  const { lineupTitle, isLineupTitle } = await import('./catalogue.ts');
  const names = ['Mary Jam', 'Refute', 'Gauze'];
  assert.equal(lineupTitle(names), 'Mary Jam · Refute · Gauze');
  assert.equal(lineupTitle(['Mary Jam', ' ']), 'Mary Jam');
  assert.equal(isLineupTitle('Mary Jam · Refute · Gauze', names), true);
  assert.equal(isLineupTitle('Mary Jam, Refute, and Gauze', names), true);
  assert.equal(isLineupTitle('Winter Shindig', names), false);
});

test('Fresh Cuts comes from series membership, tagged by its night number', () => {
  const shindig = { seriesId: 2, slug: 'winter-shindig-2026', name: 'Winter Shindig 2026', nightNumber: 2 };
  const fc = (nightNumber?: number) => ({ seriesId: 1, slug: 'fresh-cuts', name: 'Fresh Cuts', nightNumber });
  assert.equal(isFreshCuts({ series: [] }), false);
  assert.equal(isFreshCuts({ series: [shindig] }), false);
  assert.equal(isFreshCuts({ series: [shindig, fc(7)] }), true);
  assert.equal(freshCutsTag({ series: [shindig, fc(7)] }), 'FC 007');
  assert.equal(freshCutsTag({ series: [fc(11)] }), 'FC 011');
  assert.equal(freshCutsTag({ series: [fc()] }), null);
  assert.equal(freshCutsTag({ series: [shindig] }), null);
});
