import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isSquareIncomeReadOnly,
  squareChangedSinceSave,
  squareFeeFor,
  squareOnSave,
  startingSquareIncome,
} from './settlement-square.ts';

// The old rules: shows before the cutoff.
const showDate = '2026-12-12';
const before = { showDate, today: '2026-12-01' };
const showDay = { showDate, today: '2026-12-12' };
const after = { showDate, today: '2027-01-10' }; // settled in January: still the old way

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

// Read-only shows: dated 2027-01-01 or later.

test('cutoff goes by the show date: before, on, after', () => {
  assert.equal(isSquareIncomeReadOnly('2026-12-31'), false);
  assert.equal(isSquareIncomeReadOnly('2027-01-01'), true);
  assert.equal(isSquareIncomeReadOnly('2027-01-09'), true);
});

test('read-only: always what Square recorded, whatever was saved or the day', () => {
  for (const today of ['2026-12-16', '2027-01-09', '2027-01-10', '2027-02-01']) {
    assert.equal(startingSquareIncome({ showDate: '2027-01-09', today, saved: 390, advance: 350 }), 350);
  }
  assert.equal(startingSquareIncome({ showDate: '2027-01-09', today: '2027-01-10', saved: 75, advance: null }), 0);
});

const jan = '2027-01-09';

test('read-only save: the income the form sends is ignored', () => {
  assert.deepEqual(squareOnSave({ showDate: jan, recorded: 350, sentIncome: 9999, sentFee: 0 }), {
    incomeSquare: 350,
    expSquareFees: 9.1,
  });
});

test('read-only save: an edited fee is kept while the total is the same', () => {
  assert.deepEqual(squareOnSave({ showDate: jan, recorded: 350, sentIncome: 350, sentFee: 8.5 }), {
    incomeSquare: 350,
    expSquareFees: 8.5,
  });
});

test('read-only save: a payment landing while the form was open is included, fee too', () => {
  // Opened at $290, $60 came in at the door, saved.
  assert.deepEqual(
    squareOnSave({ showDate: jan, recorded: 350, sentIncome: 290, sentFee: squareFeeFor(290) }),
    { incomeSquare: 350, expSquareFees: squareFeeFor(350) },
  );
});

test('a payment or a refund after saving is flagged; saving again clears it', () => {
  assert.equal(squareChangedSinceSave({ showDate: jan, saved: 290, recorded: 290 }), false);
  assert.equal(squareChangedSinceSave({ showDate: jan, saved: 290, recorded: 350 }), true);
  assert.equal(squareChangedSinceSave({ showDate: jan, saved: 290, recorded: 270 }), true);
  const { incomeSquare } = squareOnSave({ showDate: jan, recorded: 270, sentIncome: 270, sentFee: 7.02 });
  assert.equal(squareChangedSinceSave({ showDate: jan, saved: incomeSquare, recorded: 270 }), false);
  assert.equal(squareChangedSinceSave({ showDate: jan, saved: null, recorded: 270 }), false); // nothing saved yet
});

test('an old show with hand-typed door sales is left alone', () => {
  // $290 advance + $100 typed in, opened and re-saved weeks later.
  const opened = startingSquareIncome({ ...after, saved: 390, advance: 290 });
  assert.equal(opened, 390);
  assert.deepEqual(squareOnSave({ showDate, recorded: 290, sentIncome: opened, sentFee: 10.14 }), {
    incomeSquare: 390,
    expSquareFees: 10.14,
  });
  assert.equal(squareChangedSinceSave({ showDate, saved: 390, recorded: 290 }), false);
});
