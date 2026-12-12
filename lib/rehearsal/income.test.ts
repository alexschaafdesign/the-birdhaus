import { test } from 'node:test';
import assert from 'node:assert/strict';
import { incomeByBand, incomeByMonth, inCell, monthRange, rateCardCents, sessionCents, type IncomeSession } from './income.ts';

const CARD = {
  rateHourlyCents: 2000,
  ratePackages: [
    { minutes: 180, cents: 5000 },
    { minutes: 360, cents: 10000 },
  ],
};

const NOW = new Date('2026-12-15T18:00:00Z');
let id = 0;
function s(over: Partial<IncomeSession> & { start: string; hours?: number }): IncomeSession {
  const startsAt = new Date(over.start);
  const endsAt = new Date(startsAt.getTime() + (over.hours ?? 3) * 3_600_000);
  return {
    id: ++id,
    catalogueId: `R${id}`,
    bandId: 1,
    bandName: 'Band',
    startsAt,
    endsAt,
    status: 'confirmed',
    paymentStatus: 'unpaid',
    paymentMethod: 'venmo',
    paymentProvider: null,
    seriesFreq: null,
    bandRateCents: null,
    bandComped: false,
    rateNotes: '',
    month: over.start.slice(0, 7),
    ...over,
  };
}

test('a session is worth the rate card, repeating or not, unless the band has a special rate', () => {
  assert.equal(rateCardCents(s({ start: '2026-12-01T23:00:00Z' }), CARD), 5000);
  assert.equal(rateCardCents(s({ start: '2026-12-01T23:00:00Z', hours: 2 }), CARD), 4000);
  assert.equal(rateCardCents(s({ start: '2026-12-01T23:00:00Z', seriesFreq: 'weekly' }), CARD), 5000);
  assert.equal(rateCardCents(s({ start: '2026-12-01T23:00:00Z', seriesFreq: 'weekly', bandRateCents: 3750 }), CARD), 3750);
  assert.equal(rateCardCents(s({ start: '2026-12-01T23:00:00Z', hours: 2, bandRateCents: 3750 }), CARD), 3750);
  assert.equal(rateCardCents(s({ start: '2026-12-01T23:00:00Z', seriesFreq: 'biweekly' }), CARD), 5000);
});

test('comped session, comped band and refunded count $0', () => {
  assert.equal(sessionCents(s({ start: '2026-12-01T23:00:00Z', paymentStatus: 'comped' }), CARD), 0);
  assert.equal(sessionCents(s({ start: '2026-12-01T23:00:00Z', bandComped: true }), CARD), 0);
  assert.equal(sessionCents(s({ start: '2026-12-01T23:00:00Z', paymentStatus: 'refunded' }), CARD), 0);
});

test('a month splits into received, owed and upcoming; pending sits apart', () => {
  const [dec, jan] = incomeByMonth(
    [
      s({ start: '2026-12-01T23:00:00Z', paymentStatus: 'paid' }), // received 50
      s({ start: '2026-12-08T23:00:00Z' }), // owed 50
      s({ start: '2026-12-20T23:00:00Z' }), // upcoming 50
      s({ start: '2026-12-22T23:00:00Z', paymentStatus: 'comped' }), // comped
      s({ start: '2026-12-23T23:00:00Z', status: 'pending' }), // pending 50
      s({ start: '2027-01-05T23:00:00Z', bandComped: true }), // comped band
    ],
    ['2026-12', '2027-01'],
    CARD,
    NOW,
  );
  assert.deepEqual(dec, {
    month: '2026-12',
    sessions: 4,
    expectedCents: 15000,
    receivedCents: 5000,
    owedCents: 5000,
    owedSessions: 1,
    upcomingCents: 5000,
    pendingCents: 5000,
    pendingSessions: 1,
    compedSessions: 1,
    freeSessions: 0,
  });
  assert.equal(jan.expectedCents, 0);
  assert.equal(jan.compedSessions, 1);
});

test('month range runs back and ahead across the year', () => {
  assert.deepEqual(monthRange('2026-12', 1, 2), ['2026-11', '2026-12', '2027-01', '2027-02']);
});

test('each cell lists exactly the sessions behind its number', () => {
  const list = [
    s({ start: '2026-12-01T23:00:00Z', paymentStatus: 'paid' }),
    s({ start: '2026-12-08T23:00:00Z' }),
    s({ start: '2026-12-20T23:00:00Z' }),
    s({ start: '2026-12-22T23:00:00Z', paymentStatus: 'comped' }),
    s({ start: '2026-12-23T23:00:00Z', status: 'pending' }),
    s({ start: '2026-12-09T23:00:00Z', paymentStatus: 'refunded' }),
  ];
  const ids = (cell: Parameters<typeof inCell>[1]) => list.filter((x) => inCell(x, cell, NOW)).map((x) => x.startsAt.getUTCDate());
  assert.deepEqual(ids('sessions'), [1, 8, 20, 22, 9]);
  assert.deepEqual(ids('expected'), [1, 8, 20]);
  assert.deepEqual(ids('received'), [1]);
  assert.deepEqual(ids('owed'), [8]);
  assert.deepEqual(ids('upcoming'), [20]);
  assert.deepEqual(ids('comped'), [22]);
  assert.deepEqual(ids('requests'), [23]);
});

test('by band: most owed first', () => {
  const rows = incomeByBand(
    [
      s({ start: '2026-12-01T23:00:00Z', bandId: 1, bandName: 'Paid Up', paymentStatus: 'paid' }),
      s({ start: '2026-12-02T23:00:00Z', bandId: 2, bandName: 'Owes', hours: 2 }),
      s({ start: '2027-01-02T23:00:00Z', bandId: 3, bandName: 'Free', bandComped: true }),
    ],
    CARD,
    NOW,
  );
  assert.deepEqual(rows.map((r) => [r.bandName, r.owedCents, r.expectedCents, r.compedSessions]), [
    ['Owes', 4000, 4000, 0],
    ['Paid Up', 0, 5000, 0],
    ['Free', 0, 0, 1],
  ]);
});

test('free sessions count $0, including one that turns free once the others are paid', () => {
  const set = ['05', '12', '19', '26'].map((d, i) => s({ start: `2026-12-${d}T19:00:00Z`, seriesFreq: 'weekly', willBeFree: i === 3 }));
  const [dec] = incomeByMonth(set, ['2026-12'], CARD, NOW);
  assert.equal(dec.expectedCents, 15000);
  assert.equal(dec.freeSessions, 1);
  assert.equal(sessionCents(s({ start: '2026-12-26T19:00:00Z', paymentStatus: 'free' }), CARD), 0);
  // Paid for anyway: counts.
  assert.equal(sessionCents(s({ start: '2026-12-26T19:00:00Z', paymentStatus: 'paid', willBeFree: true }), CARD), 5000);
});
