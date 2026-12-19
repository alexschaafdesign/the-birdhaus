import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_SETTLEMENT_VALUES,
  dealForShow,
  isSavedSettlement,
  openingSettlementValues,
  type SettlementDbRow,
} from './settlements.ts';

// A row as postgres.js returns it: the old column defaults.
const row = (over: Partial<SettlementDbRow> = {}): SettlementDbRow => ({
  deal_type: 'straight_split', deal_threshold: '0.00', artist_split_pct: '75.00', venue_redirect_pct: '0',
  income_square: '0', income_venmo: '0', income_cash: '0', exp_square_fees: '0', exp_venmo_fees: '0',
  exp_sound_engineer: '0', exp_photos: '0', exp_door_person: '0', exp_ad_print: '0', exp_ad_online: '0',
  exp_snacks: '0', exp_beer: '0', beverage_income_venmo: '0', beverage_income_cash: '0',
  extra_line_items: [], notes: null, attendance: null, photographer_name: null, sound_engineer_name: null,
  door_person_name: null, sound_paid: false, photographer_paid: false, door_paid: false,
  sound_paid_method: null, photographer_paid_method: null, door_paid_method: null, paid_flags_only: false,
  ...over,
});
const prefill = { soundEngineerName: 'Ty', expSoundEngineer: 125, attendance: 40 };

test('a row holding only paid flags is not a settlement', () => {
  assert.equal(isSavedSettlement(null), false);
  assert.equal(isSavedSettlement(row({ paid_flags_only: true })), false);
  assert.equal(isSavedSettlement(row()), true);
});

test('paid-flags row: opens like a new settlement, keeping the flags', () => {
  const v = openingSettlementValues(
    row({ paid_flags_only: true, sound_paid: true, sound_paid_method: 'venmo' }),
    prefill,
  );
  assert.equal(v.dealType, 'venue_guarantee_then_split');
  assert.equal(v.dealThreshold, 100);
  assert.equal(v.soundEngineerName, 'Ty');
  assert.equal(v.expSoundEngineer, 125);
  assert.equal(v.attendance, 40);
  assert.equal(v.soundPaid, true);
  assert.equal(v.soundPaidMethod, 'venmo');
});

test('no row: the standard values plus prefill; saved row: exactly what was saved', () => {
  assert.deepEqual(openingSettlementValues(undefined, prefill), { ...DEFAULT_SETTLEMENT_VALUES, ...prefill });
  const saved = openingSettlementValues(row({ income_square: '390.00' }), prefill);
  assert.equal(saved.incomeSquare, 390);
  assert.equal(saved.soundEngineerName, null);
  assert.equal(saved.dealType, 'straight_split');
});

test('the deal for a show: saved, else standard', () => {
  const standard = { dealType: 'venue_guarantee_then_split', dealThreshold: 100, artistSplitPct: 75 };
  assert.deepEqual(dealForShow(undefined), standard);
  assert.deepEqual(dealForShow(row({ paid_flags_only: true })), standard);
  assert.deepEqual(dealForShow(row({ artist_split_pct: '80.00' })), {
    dealType: 'straight_split', dealThreshold: 0, artistSplitPct: 80,
  });
});
