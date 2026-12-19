// The settlement's Square income. Two sets of rules, split by the SHOW's date
// (not today's, so a December 2026 show settled in January still works the old way):
//
// Shows from SQUARE_READ_ONLY_FROM on: it's whatever Square recorded for the
// show (advance + door QR, refunds out; lib/ticket-sales). Nobody types it: the
// form shows it as text and the server works it out again on save.
//
// Earlier shows: the field is editable and starts at startingSquareIncome below.
// Their saved numbers include door card sales typed in by hand, so they are
// never recalculated.
//
// Dollars; dates are YYYY-MM-DD venue days. PURE: tested.

import { FEE_INCOME_FIELDS } from './settlements.ts';

export const SQUARE_READ_ONLY_FROM = '2027-01-01';

export function isSquareIncomeReadOnly(showDate: string): boolean {
  return showDate >= SQUARE_READ_ONLY_FROM;
}

const FEE_RATE = FEE_INCOME_FIELDS.find((f) => f.feeKey === 'expSquareFees')?.rate ?? 0;

export function squareFeeFor(income: number): number {
  return Number((income * FEE_RATE).toFixed(2));
}

export function sameMoney(a: number, b: number): boolean {
  return Math.round(a * 100) === Math.round(b * 100);
}

// What a save stores. For a read-only show the income is always what Square
// recorded. The sent income is never stored; it only says which total the sent
// fee was for: the same one → keep the fee (it may have been edited), a
// different one → the fee follows the new total.
export function squareOnSave(v: {
  showDate: string;
  recorded: number;
  sentIncome: number;
  sentFee: number;
}): { incomeSquare: number; expSquareFees: number } {
  if (!isSquareIncomeReadOnly(v.showDate)) return { incomeSquare: v.sentIncome, expSquareFees: v.sentFee };
  return {
    incomeSquare: v.recorded,
    expSquareFees: sameMoney(v.sentIncome, v.recorded) ? v.sentFee : squareFeeFor(v.recorded),
  };
}

// True when a read-only show's live total has moved since the settlement was
// saved (a payment or a refund came in). The PDF, summary and Money pages read
// the saved number until the next save.
export function squareChangedSinceSave(v: { showDate: string; saved: number | null; recorded: number }): boolean {
  return isSquareIncomeReadOnly(v.showDate) && v.saved !== null && !sameMoney(v.saved, v.recorded);
}

// What the form's Square income starts at, given the last saved number and the
// show's current Square sales (null = none were ever recorded).
//
// Read-only shows: the sales. Earlier shows:
// - Nothing saved yet: advance sales.
// - Before the show: advance sales, even over a saved number, so it can't go stale.
// - Show day: advance sales, unless more than that is already saved. Door card
//   sales get added to this field on the night, and must not be wiped.
// - After the show: the saved number stays (the form still offers "apply").
export function startingSquareIncome(v: {
  saved: number | null;
  advance: number | null;
  showDate: string;
  today: string;
}): number {
  if (isSquareIncomeReadOnly(v.showDate)) return v.advance ?? 0;
  if (v.saved === null) return v.advance ?? 0;
  if (v.advance === null || v.today > v.showDate) return v.saved;
  if (v.today === v.showDate) return Math.max(v.saved, v.advance);
  return v.advance;
}
