import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyLines } from './actuals.ts';
import { actualPerShow, forecastByMonth, forecastPlan, monthsDone, planPerShow } from './plan.ts';
import { blankPlan, monthsSoFar, payoutPerShowCents, planByMonth, planMonth, validatePlan, variance, type Plan } from './plan.ts';
import { net, totalExpenses, totalIncome } from './actuals.ts';

// The 2027 sheet's assumptions (fee rate aside).
const sheet: Plan = {
  ...blankPlan(2027),
  avgDoorCents: 37000,
  avgCoolerCents: 3300,
  houseCutCents: 10000,
  artistSplitPct: 75,
  soundCents: 12500,
  suppliesCents: 6200,
  feePct: 0,
  sessionCents: 5000,
  showsByMonth: [8, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  sessionsByMonth: Array(12).fill(3),
};

test('payout per show follows the door deal: split of what is left after the house cut', () => {
  assert.equal(payoutPerShowCents(sheet), 20250); // 75% of $270
  assert.equal(payoutPerShowCents({ avgDoorCents: 8000, houseCutCents: 10000, artistSplitPct: 75 }), 0);
});

test('the year matches the sheet’s Budget tab (without its fee line)', () => {
  const year = planByMonth(sheet).reduce(
    (t, l) => ({
      door: t.door + l.door,
      cooler: t.cooler + l.cooler,
      rehearsal: t.rehearsal + l.rehearsal,
      payouts: t.payouts + l.payouts,
      sound: t.sound + l.sound,
      supplies: t.supplies + l.supplies,
    }),
    { door: 0, cooler: 0, rehearsal: 0, payouts: 0, sound: 0, supplies: 0 },
  );
  assert.deepEqual(year, { door: 1924000, cooler: 171600, rehearsal: 180000, payouts: 1053000, sound: 650000, supplies: 322400 });
});

test('January (8 shows) is twice February', () => {
  const [jan, feb] = planByMonth(sheet);
  assert.equal(jan.door, 2 * feb.door);
  assert.equal(totalIncome(jan), 296000 + 26400 + 15000);
  assert.equal(net(feb), totalIncome(feb) - totalExpenses(feb));
});

test('producing is the month’s planned amount, outside the fee base', () => {
  const p = { ...sheet, feePct: 2.2, producingByMonth: [0, 0, 80000, ...Array(9).fill(0)] };
  assert.equal(planMonth(p, 2).producing, 80000);
  assert.equal(planMonth(p, 2).fees, planMonth({ ...p, producingByMonth: Array(12).fill(0) }, 2).fees);
  assert.equal(validatePlan({ ...p, producingByMonth: [1] }).ok, false);
  const old = validatePlan({ ...sheet, producingByMonth: undefined });
  assert.ok(old.ok && old.value.producingByMonth.length === 12);
});

test('design is the month’s planned amount; a plan locked before it existed reads as zero', () => {
  const p = { ...sheet, designByMonth: [50000, ...Array(11).fill(0)] };
  assert.equal(planMonth(p, 0).design, 50000);
  assert.equal(totalIncome(planMonth(p, 0)) - totalIncome(planMonth(sheet, 0)), 50000);
  const old = validatePlan({ ...sheet, designByMonth: undefined });
  assert.ok(old.ok && old.value.designByMonth.every((c) => c === 0));
});

test('private events are the month’s planned amount; a plan locked before they existed reads as zero', () => {
  const p = { ...sheet, privateEventsByMonth: [60000, ...Array(11).fill(0)] };
  assert.equal(totalIncome(planMonth(p, 0)) - totalIncome(planMonth(sheet, 0)), 60000);
  const old = validatePlan({ ...sheet, privateEventsByMonth: undefined });
  assert.ok(old.ok && old.value.privateEventsByMonth.every((c) => c === 0));
});

test('fees are a share of door + cooler only', () => {
  const l = planMonth({ ...sheet, feePct: 2.2 }, 1);
  assert.equal(l.fees, Math.round((148000 + 13200) * 0.022));
});

test('variance is positive when better: more income, or less cost', () => {
  assert.equal(variance('door', 1000, 1200), 200);
  assert.equal(variance('door', 1000, 800), -200);
  assert.equal(variance('sound', 1000, 800), 200);
  assert.equal(variance('sound', 1000, 1200), -200);
});

test('forecast: actuals for finished months, then plan raised to bookings', () => {
  const booked = { shows: [10, 6, ...Array(10).fill(0)], sessions: Array(12).fill(0) };
  assert.deepEqual(forecastPlan(sheet, booked).showsByMonth.slice(0, 3), [10, 6, 4]);
  const actual = Array.from({ length: 12 }, () => ({ ...emptyLines(), door: 111 }));
  const f = forecastByMonth(actual, sheet, booked, 1);
  assert.equal(f[0].door, 111); // January done: actual
  assert.equal(f[1].door, 6 * 37000); // February: 6 booked beats 4 planned
  assert.equal(f[2].door, 4 * 37000);
});

test('monthsDone', () => {
  assert.equal(monthsDone(2027, '2027-03-02'), 2);
  assert.equal(monthsDone(2027, '2027-01-15'), 0);
  assert.equal(monthsDone(2026, '2027-03-02'), 12);
  assert.equal(monthsDone(2028, '2027-03-02'), 0);
});

test('per-show check: plan per show vs settled averages', () => {
  const p = planPerShow({ ...sheet, feePct: 0 });
  assert.deepEqual(p, { door: 37000, cooler: 3300, payouts: 20250, sound: 12500, supplies: 6200, fees: 0, net: 37000 + 3300 - 20250 - 12500 - 6200 });
  assert.equal(actualPerShow(emptyLines(), 0), null);
  const a = actualPerShow({ ...emptyLines(), door: 90000, cooler: 9000, payouts: 45000, sound: 37500, supplies: 15000, fees: 1500 }, 3)!;
  assert.equal(a.door, 30000);
  assert.equal(a.net, Math.round((90000 + 9000 - 45000 - 37500 - 15000 - 1500) / 3));
});

test('monthsSoFar', () => {
  assert.equal(monthsSoFar(2026, '2027-03-02'), 12);
  assert.equal(monthsSoFar(2027, '2027-03-02'), 3);
  assert.equal(monthsSoFar(2028, '2027-03-02'), 0);
});

test('validatePlan accepts a whole plan and rejects bad fields', () => {
  assert.equal(validatePlan(sheet).ok, true);
  assert.equal(validatePlan({ ...sheet, avgDoorCents: -1 }).ok, false);
  assert.equal(validatePlan({ ...sheet, artistSplitPct: 120 }).ok, false);
  assert.equal(validatePlan({ ...sheet, showsByMonth: [1, 2, 3] }).ok, false);
  assert.equal(validatePlan({ ...sheet, sessionsByMonth: Array(12).fill(1.5) }).ok, false);
  assert.equal(validatePlan(null).ok, false);
  const missing = validatePlan({ year: 2027 });
  assert.equal(missing.ok, false);
  assert.match(missing.ok ? '' : missing.error, /Average door/);
  const noNotes = validatePlan({ ...sheet, notes: undefined });
  assert.equal(noNotes.ok && noNotes.value.notes, '');
});
