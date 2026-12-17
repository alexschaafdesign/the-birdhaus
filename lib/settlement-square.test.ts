import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startingSquareIncome } from './settlement-square.ts';

const showDate = '2027-01-09';
const before = { showDate, today: '2026-12-16' };
const showDay = { showDate, today: '2027-01-09' };
const after = { showDate, today: '2027-01-10' };

test('nothing saved: starts at advance sales, or 0', () => {
  assert.equal(startingSquareIncome({ ...before, saved: null, advance: 290 }), 290);
  assert.equal(startingSquareIncome({ ...after, saved: null, advance: null }), 0);
});

test('before the show: follows advance sales up and down', () => {
  assert.equal(startingSquareIncome({ ...before, saved: 140, advance: 290 }), 290);
  assert.equal(startingSquareIncome({ ...before, saved: 320, advance: 290 }), 290);
  assert.equal(startingSquareIncome({ ...before, saved: 140, advance: 0 }), 0);
});

test('no Square tickets: a typed-in number stays', () => {
  assert.equal(startingSquareIncome({ ...before, saved: 75, advance: null }), 75);
});

test('show day: catches up, but never wipes door sales', () => {
  assert.equal(startingSquareIncome({ ...showDay, saved: 140, advance: 290 }), 290);
  assert.equal(startingSquareIncome({ ...showDay, saved: 390, advance: 290 }), 390);
});

test('after the show: the saved number is final', () => {
  assert.equal(startingSquareIncome({ ...after, saved: 140, advance: 290 }), 140);
});
