import test from 'node:test';
import assert from 'node:assert/strict';
import { renderConfirmationBody, renderConfirmationSubject, type ConfirmationVars } from './confirmation-render.ts';

const vars: ConfirmationVars = {
  text: { name: '<b>Sam</b> {date} **x**', show: 'Book & Rave', date: 'Saturday, January 16', doors: null },
  buttons: {
    'donate button': { href: 'https://x.test/t?a=1&b=2', label: 'Donate →', textLabel: 'Donate' },
    'show button': { href: null, label: 'Show', textLabel: 'Show' },
  },
  flyer: null,
};

test('placeholders fill in once, escaped, and never act as markup', () => {
  const { html, text } = renderConfirmationBody('hi {Name}! **{show}** at {doors} {typo}', vars);
  assert.ok(html.includes('hi &lt;b&gt;Sam&lt;/b&gt; {date} **x**! <strong>Book &amp; Rave</strong> at TBA {typo}'));
  assert.ok(text.startsWith('hi <b>Sam</b> {date} **x**! Book & Rave at TBA {typo}'));
});

test('typed HTML is escaped', () => {
  assert.ok(!renderConfirmationBody('<script>x</script>', vars).html.includes('<script>'));
});

test('buttons, lists, fine print and missing pieces', () => {
  const { html, text } = renderConfirmationBody(
    '{flyer}\n\nBring:\n- a book\n- a pillow\n\nGive:\n{donate button}\n\n{show button}\n\n_fine print_',
    vars
  );
  assert.equal(html.match(/<li/g)?.length, 2);
  assert.ok(html.includes('href="https://x.test/t?a=1&amp;b=2"'));
  assert.ok(html.includes('<em>fine print</em>'));
  assert.ok(!html.includes('<img') && !html.includes('{'));
  assert.ok(text.startsWith('Bring:\n- a book\n- a pillow\n\nGive:\nDonate: https://x.test/t?a=1&b=2\n\nfine print\n\n--'));
});

test('subject is one line', () => {
  assert.equal(renderConfirmationSubject('For {show}\n now', vars), 'For Book & Rave now');
});
