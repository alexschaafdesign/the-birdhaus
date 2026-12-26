import test from 'node:test';
import assert from 'node:assert/strict';
import { joinBandEmails, parseBandEmailsInput, splitBandEmails } from './band-emails.ts';

test('a single address is unchanged', () => {
  assert.deepEqual(splitBandEmails('band@example.com'), ['band@example.com']);
  assert.deepEqual(parseBandEmailsInput(' band@example.com '), { value: 'band@example.com' });
});

test('splits, trims, unwraps names and drops blanks and repeats', () => {
  assert.deepEqual(splitBandEmails('a@x.com, Bo <b@y.com>;A@x.com,\nc@z.com,,'), ['a@x.com', 'b@y.com', 'c@z.com']);
});

test('nothing entered stores null', () => {
  for (const v of [null, undefined, '', ' , ', 5]) assert.deepEqual(parseBandEmailsInput(v), { value: null });
});

test('a typo is reported, not dropped', () => {
  assert.deepEqual(parseBandEmailsInput('a@x.com, nope'), { invalid: 'nope' });
  assert.deepEqual(parseBandEmailsInput('a@x.com b@y.com'), { invalid: 'a@x.com b@y.com' });
});

test('the stored form round-trips', () => {
  const list = ['a@x.com', 'b@y.com'];
  assert.deepEqual(splitBandEmails(joinBandEmails(list)), list);
});
