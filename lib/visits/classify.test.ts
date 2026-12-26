import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceOf, isBot, publicPath, showPath, sourceOf } from './classify.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
const src = (o: Partial<Parameters<typeof sourceOf>[0]>) =>
  sourceOf({ utm: null, referrer: '', userAgent: MAC, host: 'www.thebirdhaus.org', ...o });

test('public pages are counted', () => {
  for (const p of ['/', '/archive', '/bands', '/bands/bird-dog', '/shows/BH-270115', '/shows/BH-270115/tickets', '/series/fresh-cuts', '/rehearsal'])
    assert.equal(publicPath(p), p);
  assert.equal(publicPath('/archive/'), '/archive');
});

test('secret links, admin and query strings are never counted', () => {
  for (const p of ['/hub/abc', '/door/abc', '/producing/abc', '/invite/abc', '/rehearsal/book/abc', '/rehearsal/review/abc', '/admin', '/admin/shows', '/account', '/login', '/tv', '/shows/BH-270115?r=secret', '//evil.com', 'x', null, 5])
    assert.equal(publicPath(p), null, String(p));
});

test('show pages and their tickets page', () => {
  assert.deepEqual(showPath('/shows/BH-270115'), { param: 'BH-270115', tickets: false });
  assert.deepEqual(showPath('/shows/BH-270115/tickets'), { param: 'BH-270115', tickets: true });
  assert.equal(showPath('/bands/x'), null);
});

test('sources', () => {
  assert.equal(src({}), null);
  assert.equal(src({ referrer: 'https://l.instagram.com/?u=x' }), 'Instagram');
  assert.equal(src({ referrer: 'https://www.google.com/' }), 'Google');
  assert.equal(src({ referrer: 'https://www.racketmn.com/a?b=c' }), 'racketmn.com');
  assert.equal(src({ referrer: 'https://thebirdhaus.org/archive' }), null);
  assert.equal(src({ referrer: 'https://checkout.square.site/x' }), null);
  assert.equal(src({ referrer: 'android-app://com.foo' }), null);
  assert.equal(src({ utm: 'IG', referrer: 'https://google.com' }), 'Instagram');
  assert.equal(src({ utm: 'flyer-qr' }), 'flyer-qr');
  assert.equal(src({ utm: 'constructor' }), 'constructor');
  assert.equal(src({ utm: 'someone@example.com' }), null);
  assert.equal(src({ userAgent: `${IPHONE} Instagram 300.0` }), 'Instagram');
});

test('bots and devices', () => {
  assert.equal(isBot(null), true);
  assert.equal(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)'), true);
  assert.equal(isBot(IPHONE), false);
  assert.equal(isBot(MAC), false);
  assert.equal(deviceOf(IPHONE), 'phone');
  assert.equal(deviceOf(MAC), 'computer');
  assert.equal(deviceOf('Mozilla/5.0 (Linux; Android 15; SM-X200) Safari'), 'tablet');
});
