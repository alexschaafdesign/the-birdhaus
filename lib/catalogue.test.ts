import { test } from 'node:test';
import assert from 'node:assert/strict';
import { to12h, to24h, freshCutsTag, isFreshCuts, folderSlug, showNaming } from './catalogue.ts';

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

test('listName is the lineup unless the show asks for its title', async () => {
  const { listName } = await import('./catalogue.ts');
  const title = 'Ambient Book Rave (ft. Nikki Lemire)';
  const bands = [{ name: 'Nikki Lemire' }];
  assert.equal(listName({ title, bands, titleInLists: false }), 'Nikki Lemire');
  assert.equal(listName({ title, bands, titleInLists: true }), title);
  assert.equal(listName({ title, bands: [], titleInLists: false }), title);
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

const named = (over: Partial<Parameters<typeof showNaming>[0]>) =>
  showNaming({
    catalogueId: 'BH-261114',
    title: 'Bird Dog · Los Güeys',
    bands: [{ name: 'Bird Dog' }, { name: 'Los Güeys' }],
    series: [],
    ...over,
  });
const residency = { seriesId: 1, slug: 'radiator-girl', name: 'Radiator Girl January Residency', nightNumber: 1 };
const freshCuts = { seriesId: 2, slug: 'fresh-cuts', name: 'Fresh Cuts', nightNumber: 11 };

test('folder label: own title, then series, then headliner', () => {
  assert.equal(named({ title: 'FRESH CUTS XI', series: [freshCuts] }).folder, 'BH-261114_fresh-cuts-xi');
  assert.equal(named({ title: 'The 6th Annual Winter Shindig' }).folder, 'BH-261114_the-6th-annual-winter-shindig');
  // A title that only spells out the lineup (either form) isn't a title.
  assert.equal(named({ series: [residency] }).folder, 'BH-261114_radiator-girl-january-residency');
  assert.equal(named({}).folder, 'BH-261114_bird-dog');
  assert.equal(named({ title: 'Bird Dog and Los Güeys' }).folder, 'BH-261114_bird-dog');
});

test('folder label: first of several series; headliner as billed', () => {
  assert.equal(named({ series: [residency, freshCuts] }).folder, 'BH-261114_radiator-girl-january-residency');
  const solo = [{ name: 'Yellow Ostrich', billedAs: 'Alex Schaaf (Yellow Ostrich)' }];
  assert.equal(named({ title: 'Yellow Ostrich', bands: solo }).folder, 'BH-261114_alex-schaaf-yellow-ostrich');
});

test('folder label: skips names that slug to nothing, and is never empty', () => {
  assert.equal(named({ title: '???', bands: [{ name: 'Bird Dog' }] }).folder, 'BH-261114_bird-dog');
  assert.equal(named({ title: '', bands: [{ name: '!!!' }] }).folder, 'BH-261114_show');
  assert.equal(named({ title: '', bands: [] }).folder, 'BH-261114_show');
});

test('folderSlug: accents, apostrophes, ampersands, punctuation', () => {
  assert.equal(folderSlug('Los Güeys'), 'los-gueys');
  assert.equal(folderSlug('Los Gu\u0308eys'), 'los-gueys'); // already decomposed
  assert.equal(folderSlug('Sigur Rós / Mø / Straße'), 'sigur-ros-mo-strasse');
  assert.equal(folderSlug("Alex's & Sam’s"), 'alexs-and-sams');
  assert.equal(folderSlug('R&B Night'), 'r-and-b-night');
  assert.equal(folderSlug('  --A.B. (solo) + C!! '), 'a-b-solo-c');
  assert.equal(folderSlug('???'), '');
});

test('a same-day second night keeps its "b" in the folder and set ids', () => {
  const b = named({ catalogueId: 'BH-261114b' });
  assert.equal(b.id, 'BH-261114b');
  assert.equal(b.folder, 'BH-261114b_bird-dog');
  assert.deepEqual(b.setIds, ['BH-261114b-1', 'BH-261114b-2']);
  assert.deepEqual(named({}).setIds, ['BH-261114-1', 'BH-261114-2']);
});

test('showNaming carries the Fresh Cuts tag', () => {
  assert.equal(named({ series: [freshCuts] }).seriesTag, 'FC 011');
  assert.equal(named({ series: [residency] }).seriesTag, null);
});
