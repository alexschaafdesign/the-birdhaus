import test from 'node:test';
import assert from 'node:assert/strict';
import { emailFrom } from './email-sender.ts';

test('the sender name is ours, whatever the environment holds', () => {
  const before = process.env.RESEND_FROM_EMAIL;
  try {
    process.env.RESEND_FROM_EMAIL = 'a@x.test';
    assert.equal(emailFrom(), 'the Birdhaus <a@x.test>');
    process.env.RESEND_FROM_EMAIL = 'RSVPs <b@x.test>';
    assert.equal(emailFrom(), 'the Birdhaus <b@x.test>');
    process.env.RESEND_FROM_EMAIL = '';
    assert.equal(emailFrom(), undefined);
  } finally {
    if (before === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = before;
  }
});
