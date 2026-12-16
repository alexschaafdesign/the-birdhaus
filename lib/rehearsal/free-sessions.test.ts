import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeCards, planFree, projectedFree, type FreeInput } from './free-sessions.ts';

// s('P3 P3 U1'): P paid, U unpaid, F free, C comped, R refunded; the number is
// hours. One a week; ids count from 1.
function s(text: string): FreeInput[] {
  const status: Record<string, string> = { P: 'paid', U: 'unpaid', F: 'free', C: 'comped', R: 'refunded' };
  return text.split(' ').map((x, i) => {
    const startsAt = new Date(Date.UTC(2026, 11, 1 + i * 7, 20));
    return { id: i + 1, startsAt, endsAt: new Date(startsAt.getTime() + Number(x.slice(1)) * 3_600_000), paymentStatus: status[x[0]] };
  });
}

test('three paid sessions make the next unpaid one free', () => {
  assert.deepEqual(planFree(s('P3 P3 U3 U3')), { free: [], unfree: [] });
  assert.deepEqual(planFree(s('P3 P3 P3 U3 U3')), { free: [4], unfree: [] });
  assert.deepEqual(planFree(s('P3 P3 P3 P3 P3 P3 U3 U3 U3')), { free: [7, 8], unfree: [] });
});

test('lengths count on their own; only 1 and 3 hours count', () => {
  assert.deepEqual(planFree(s('P1 P1 P1 U3')).free, []);
  assert.deepEqual(planFree(s('P1 P1 P1 U3 U1')).free, [5]);
  assert.deepEqual(planFree(s('P1 P3 P1 P3 U1 U3')).free, []);
  assert.deepEqual(planFree(s('P2 P2 P2 U2')).free, []);
});

test('comped, refunded and free sessions earn nothing', () => {
  assert.deepEqual(planFree(s('P3 C3 P3 U3')).free, []);
  assert.deepEqual(planFree(s('P3 R3 P3 U3')).free, []);
  assert.deepEqual(planFree(s('P3 P3 P3 F3 U3')), { free: [], unfree: [] });
  assert.deepEqual(planFree(s('P3 P3 P3 F3 P3 P3 U3')).free, []);
  assert.deepEqual(planFree(s('P3 P3 P3 F3 P3 P3 P3 U3')).free, [8]);
});

test('an unpaid session from before the free one was earned stays owed', () => {
  assert.deepEqual(planFree(s('P3 P3 U3 P3 U3')).free, [5]);
});

test('a free session stays put when an earlier one is paid late', () => {
  assert.deepEqual(planFree(s('P3 P3 P3 U3 P3 F3')), { free: [], unfree: [] });
});

test('undoing a payment takes the free session back; off-length free ones too', () => {
  assert.deepEqual(planFree(s('P3 P3 U3 F3')), { free: [], unfree: [4] });
  assert.deepEqual(planFree(s('P3 P3 P3 F3 F3')), { free: [], unfree: [5] });
  assert.deepEqual(planFree(s('P3 P3 P3 F2')), { free: [], unfree: [4] });
});

test('applying a plan settles: running it again changes nothing', () => {
  for (const text of ['P3 P3 P3 U3 U3', 'P3 P3 U3 F3', 'P1 P1 P1 U3 U1 P3', 'P3 P3 U3 P3 U3 F1']) {
    const list = s(text);
    const plan = planFree(list);
    for (const x of list) {
      if (plan.free.includes(x.id)) x.paymentStatus = 'free';
      if (plan.unfree.includes(x.id)) x.paymentStatus = 'unpaid';
    }
    const again = planFree(list);
    assert.deepEqual(again.unfree, []);
  }
});

test('looking ahead: a weekly set of four shows the 4th as free', () => {
  assert.deepEqual(projectedFree(s('U3 U3 U3 U3')), [4]);
  assert.deepEqual(projectedFree(s('P3 U3 U3 U3 U3 U3 U3 U3')), [4, 8]);
  assert.deepEqual(projectedFree(s('P3 P3 P3 F3 U3 U3 U3 U3')), [8]);
  assert.deepEqual(projectedFree(s('U1 U3 U1 U3')), []);
});

test('cards show progress and what is banked', () => {
  const [one, three] = freeCards(s('P1 P1 P3 P3 P3 P3'));
  assert.deepEqual(one, { minutes: 60, paid: 2, toward: 2, available: 0, used: 0 });
  assert.deepEqual(three, { minutes: 180, paid: 4, toward: 1, available: 1, used: 0 });
  assert.deepEqual(freeCards(s('P3 P3 P3 F3'))[1], { minutes: 180, paid: 3, toward: 0, available: 0, used: 1 });
});
