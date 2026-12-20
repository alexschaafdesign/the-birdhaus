import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actualsByMonth, collectShows, net, showLines, sumMonths, totalExpenses, totalIncome, type SettledShow, type SettlementWithShow } from './actuals.ts';

const values = {
  expSquareFees: 2.6,
  expVenmoFees: 1.9,
  expSoundEngineer: 125,
  expPhotos: 40,
  expDoorPerson: 20,
  expAdPrint: 0,
  expAdOnline: 10,
  expSnacks: 5.5,
  expBeer: 0,
  extraLineItems: [
    { type: 'expense' as const, amount: 4.5 },
    { type: 'income' as const, amount: 99 }, // already inside totalIncome
  ],
};

function show(date: string, over: Partial<SettledShow['summary']> = {}): SettledShow {
  return {
    date,
    values,
    summary: { totalIncome: 400, venueAdditionalIncome: 33, bandPayout: 225, venueRedirect: 0, ...over },
  };
}

test('showLines maps a settlement onto the budget lines, in cents', () => {
  const l = showLines(show('2027-01-08'));
  assert.equal(l.door, 40000);
  assert.equal(l.cooler, 3300);
  assert.equal(l.payouts, 22500);
  assert.equal(l.sound, 12500);
  assert.equal(l.supplies, 8000); // 40 + 20 + 10 + 5.5 + 4.5
  assert.equal(l.fees, 450);
  assert.equal(l.rehearsal, 0);
});

test('net matches the settlement venue net (income − payouts − expenses − redirect)', () => {
  const l = showLines(show('2027-01-08', { venueRedirect: 10 }));
  // venueNet = 400 − 225 + 33 − (expenses 209.5) − 10 = −11.5
  assert.equal(net(l), -1150);
  assert.equal(totalIncome(l), 43300);
  assert.equal(totalExpenses(l), 22500 + 12500 + 8000 + 450 + 1000);
});

test('actualsByMonth buckets shows by date; unsettled shows add their costs but not to the count', () => {
  const months = actualsByMonth(
    2027,
    [
      show('2027-01-08'),
      show('2027-01-09'),
      show('2027-02-05'),
      show('2027-03-01', { totalIncome: 0, venueAdditionalIncome: 0, bandPayout: 0 }), // played, door not entered
      show('2026-12-31'),
    ],
    [],
  );
  assert.equal(months.length, 12);
  assert.equal(months[0].month, '2027-01');
  assert.equal(months[0].shows, 2);
  assert.equal(months[0].lines.door, 80000);
  assert.equal(months[1].shows, 1);
  assert.equal(months[2].shows, 0);
  assert.equal(months[2].lines.door, 0);
  assert.equal(months[2].lines.sound, 12500);
  assert.equal(sumMonths(months).shows, 3);
});

test('producing payments land on the producing line by month', () => {
  const months = actualsByMonth(2027, [], [], [0, 25000, ...Array(10).fill(0)]);
  assert.equal(months[1].lines.producing, 25000);
  assert.equal(totalIncome(months[1].lines), 25000);
  assert.equal(sumMonths(months).lines.producing, 25000);
});

test('design payments land on their own line, apart from producing', () => {
  const months = actualsByMonth(2027, [], [], [25000], [], [40000]);
  assert.equal(months[0].lines.producing, 25000);
  assert.equal(months[0].lines.design, 40000);
  assert.equal(totalIncome(months[0].lines), 65000);
});

test('private events land on their own income line', () => {
  const months = actualsByMonth(2027, [], [], [], [12000], [], [60000]);
  assert.equal(months[0].lines.songhaus, 12000);
  assert.equal(months[0].lines.privateEvents, 60000);
  assert.equal(totalIncome(months[0].lines), 72000);
});

test('rehearsals: played or prepaid sessions count; owed is played and unpaid; comped and future are left out', () => {
  const months = actualsByMonth(
    2027,
    [],
    [
      { month: '2027-01', cents: 5000, played: true, paid: true },
      { month: '2027-01', cents: 5000, played: true, paid: false },
      { month: '2027-01', cents: 0, played: true, paid: false }, // comped
      { month: '2027-02', cents: 5000, played: false, paid: false }, // still to come
      { month: '2027-02', cents: 5000, played: false, paid: true }, // paid ahead
    ],
  );
  assert.equal(months[0].lines.rehearsal, 10000);
  assert.equal(months[0].sessions, 2);
  assert.equal(months[0].owedCents, 5000);
  assert.equal(months[1].lines.rehearsal, 5000);
  assert.equal(months[1].sessions, 1);
});

// A settlement row as postgres.js returns it, with nothing entered.
const row = (show_id: number, over: Partial<SettlementWithShow> = {}): SettlementWithShow => ({
  show_id, show_date: '2027-01-08',
  deal_type: 'venue_guarantee_then_split', deal_threshold: '100', artist_split_pct: '75', venue_redirect_pct: '0',
  income_square: '0', income_venmo: '0', income_cash: '0', exp_square_fees: '0', exp_venmo_fees: '0',
  exp_sound_engineer: '0', exp_photos: '0', exp_door_person: '0', exp_ad_print: '0', exp_ad_online: '0',
  exp_snacks: '0', exp_beer: '0', beverage_income_venmo: '0', beverage_income_cash: '0',
  extra_line_items: [], notes: null, attendance: null, photographer_name: null, sound_engineer_name: null,
  door_person_name: null, sound_paid: true, photographer_paid: true, door_paid: false,
  sound_paid_method: null, photographer_paid_method: null, door_paid_method: null, paid_flags_only: false,
  ...over,
});

test('a row holding only paid flags leaves its show unsettled, even with a fixed band payout', () => {
  const overrides = new Map<number, (number | null)[]>([[1, [50]], [2, [50]]]);
  const { shows, settledIds } = collectShows(
    [row(1, { paid_flags_only: true }), row(2, { income_cash: '400' }), row(3, { paid_flags_only: true })],
    overrides,
    new Map(),
    '2027-02-01',
  );
  assert.deepEqual([...settledIds], [2]);
  assert.equal(shows.length, 1);
  const jan = actualsByMonth(2027, shows, [])[0];
  assert.equal(jan.shows, 1);
  assert.equal(jan.lines.door, 40000);
  assert.equal(jan.lines.payouts, 5000);
});

test('a saved settlement with nothing in it is still passed through once played', () => {
  const { shows, settledIds } = collectShows([row(1), row(2, { show_date: '2027-03-01' })], new Map(), new Map(), '2027-02-01');
  assert.equal(shows.length, 1);
  assert.equal(settledIds.size, 0);
});
