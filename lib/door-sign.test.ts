import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dealSentence, doorSignFilename, doorTicketsUrl, doorVenmoUrl, whichShowLine } from './door-sign.ts';
import { DEFAULT_SETTLEMENT_VALUES } from './settlements.ts';

const COSTS = 'to help defray costs (sound engineer, snacks, etc)';

test('standard deal reads like the old sign', () => {
  assert.equal(
    dealSentence(DEFAULT_SETTLEMENT_VALUES),
    `The door money is split between the bands (75%) and the venue (25%) - after the first $100, which goes to the venue ${COSTS}`,
  );
});

test('other numbers', () => {
  const s = dealSentence({ dealType: 'venue_guarantee_then_split', dealThreshold: 62.5, artistSplitPct: 66.67 });
  assert.match(s, /bands \(66\.67%\) and the venue \(33\.33%\) - after the first \$62\.50,/);
});

test('a straight split, or no guarantee, never mentions a first amount', () => {
  const want = `The door money is split between the bands (80%) and the venue (20%). The venue's share goes ${COSTS}`;
  // The threshold can still hold a leftover number on a straight split.
  assert.equal(dealSentence({ dealType: 'straight_split', dealThreshold: 100, artistSplitPct: 80 }), want);
  assert.equal(dealSentence({ dealType: 'venue_guarantee_then_split', dealThreshold: 0, artistSplitPct: 80 }), want);
});

test('everything to one side', () => {
  assert.equal(
    dealSentence({ dealType: 'straight_split', dealThreshold: 0, artistSplitPct: 100 }),
    'All of the door money goes to the bands',
  );
  assert.match(
    dealSentence({ dealType: 'venue_guarantee_then_split', dealThreshold: 100, artistSplitPct: 100 }),
    /goes to the bands - after the first \$100, which goes to the venue/,
  );
  assert.equal(
    dealSentence({ dealType: 'venue_guarantee_then_split', dealThreshold: 100, artistSplitPct: 0 }),
    `The door money goes to the venue ${COSTS}`,
  );
});

test('Venmo QR: note filled in, no amount, spaces as %20', () => {
  assert.equal(
    doorVenmoUrl('BH-270108', 'Winter Shindig'),
    'https://venmo.com/thebirdhaus?txn=pay&note=BH-270108%20%C2%B7%20Winter%20Shindig',
  );
});

test('a very long title is cut in the Venmo note, the id never', () => {
  const note = new URL(doorVenmoUrl('BH-270108', 'x'.repeat(200))).searchParams.get('note') ?? '';
  assert.equal(note.length, 60);
  assert.ok(note.startsWith('BH-270108 · xxx') && note.endsWith('…'));
});

test('the show line keeps the date and id whatever the title', () => {
  const show = { title: 'Winter Shindig', date: '2027-01-08', catalogueId: 'BH-270108' };
  assert.equal(whichShowLine(show), 'Winter Shindig · Friday, January 8, 2027 · BH-270108');
  const long = whichShowLine({ ...show, title: 'Word '.repeat(60) });
  assert.ok(long.length <= 94);
  assert.ok(long.endsWith('… · Friday, January 8, 2027 · BH-270108'));
});

test('Square QR goes to our page in door mode', () => {
  assert.equal(
    doorTicketsUrl('https://www.thebirdhaus.org', 'BH-270108'),
    'https://www.thebirdhaus.org/shows/BH-270108/tickets?door=1',
  );
});

test('filename', () => assert.equal(doorSignFilename('BH-270108'), 'BH-270108_door-sign.pdf'));
