import { test } from 'node:test';
import assert from 'node:assert/strict';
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
    (t, l) => ({ door: t.door + l.door, cooler: t.cooler + l.cooler, rehearsal: t.rehearsal + l.rehearsal, payouts: t.payouts + l.payouts, sound: t.sound + l.sound, supplies: t.supplies + l.supplies }),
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
