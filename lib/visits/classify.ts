// What a page view is recorded as. Pure, so it's shared by the browser tracker
// (which pages count) and the API route, and tested in classify.test.ts.

// Public pages only. An allowlist, so the pages whose URL is a secret link
// (/hub, /door, /producing, /invite, /rehearsal/book, …) are never recorded.
const PUBLIC_PAGES = [
  /^\/$/,
  /^\/(archive|bands|videos|contact|rehearsal)$/,
  /^\/(bands|series|photos)\/[\w%.~-]+$/,
  /^\/shows\/[\w%.~-]+(\/tickets)?$/,
];

// The path to record, or null when the page isn't counted.
export function publicPath(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 200) return null;
  const path = raw.length > 1 ? raw.replace(/\/+$/, '') : raw;
  return PUBLIC_PAGES.some((re) => re.test(path)) ? path : null;
}

// "/shows/BH-270115/tickets" → { param: "BH-270115", tickets: true }
export function showPath(path: string): { param: string; tickets: boolean } | null {
  const m = path.match(/^\/shows\/([^/]+)(\/tickets)?$/);
  return m ? { param: m[1], tickets: Boolean(m[2]) } : null;
}

const BOT =
  /bot\b|bot[/;]|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly|whatsapp\/|monitor|curl|wget|python|axios|node-fetch|go-http|okhttp|java\//i;

export function isBot(userAgent: string | null): boolean {
  return !userAgent || BOT.test(userAgent);
}

export type Device = 'phone' | 'tablet' | 'computer';

export function deviceOf(userAgent: string): Device {
  if (/ipad|tablet/i.test(userAgent) || (/android/i.test(userAgent) && !/mobile/i.test(userAgent))) return 'tablet';
  return /iphone|ipod|mobile|android/i.test(userAgent) ? 'phone' : 'computer';
}

const SITES: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, 'Facebook'],
  [/(^|\.)mail\.google\.com$/, 'Email'],
  [/(^|\.)google\.[a-z.]+$/, 'Google'],
  [/(^|\.)bing\.com$/, 'Bing'],
  [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
  [/(^|\.)(reddit\.com|redd\.it)$/, 'Reddit'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)bandcamp\.com$/, 'Bandcamp'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X'],
  [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)(mailchi\.mp|list-manage\.com|mailchimp\.com)$/, 'Mailing list'],
];
const TAGS: Record<string, string> = {
  ig: 'Instagram',
  instagram: 'Instagram',
  fb: 'Facebook',
  facebook: 'Facebook',
  google: 'Google',
  email: 'Email',
  mailchimp: 'Mailing list',
  newsletter: 'Mailing list',
};
// Our own pages, and Square's checkout sending a buyer back: not a source.
const OWN = /(^|\.)(thebirdhaus\.org|square\.link|square\.site|squareup\.com)$/;

// Where a visit came from, or null for direct / unknown. A utm_source on the
// link wins, then the referring site, then the app's own browser (Instagram
// and Facebook often send no referrer).
export function sourceOf(input: { utm: unknown; referrer: unknown; userAgent: string; host: string | null }): string | null {
  const tag = typeof input.utm === 'string' ? input.utm.trim().toLowerCase().slice(0, 40) : '';
  // Letters, digits, dashes: a label, never an address or a pasted URL.
  if (/^[a-z0-9][a-z0-9 _.-]*$/.test(tag)) return Object.hasOwn(TAGS, tag) ? TAGS[tag] : tag;

  if (typeof input.referrer === 'string' && input.referrer) {
    try {
      const url = new URL(input.referrer);
      const name = url.hostname.toLowerCase().replace(/^www\./, '');
      const own = OWN.test(name) || url.host === input.host;
      if (!own && /^https?:$/.test(url.protocol)) return SITES.find(([re]) => re.test(name))?.[1] ?? name.slice(0, 100);
    } catch {
      // not a URL: fall through
    }
  }
  if (/instagram/i.test(input.userAgent)) return 'Instagram';
  if (/FBAN|FBAV/.test(input.userAgent)) return 'Facebook';
  return null;
}
