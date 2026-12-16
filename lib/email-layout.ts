// The shared shell for every email the app sends. Plain on purpose: it should
// read like something Alex typed in Gmail, not like a template. No logo, ground,
// boxes or buttons; just text, bold, lists, links and the show flyer.
//
// It's light HTML rather than text/plain so links can have names and the time
// and address can be bold. Text and link colours are left to the mail client,
// which is also what makes dark mode work.
//
// Pure: no env reads beyond SITE_URL, so templates can be previewed anywhere.

import { SITE_URL } from './site.ts';

// The only colours set, each readable on a white and on a dark ground.
export const EMAIL_COLORS = {
  red: '#D93025', // warnings in admin notices
  meta: '#767676', // quiet asides
  rule: '#999999', // table hairlines
} as const;

export const EMAIL_FONT = 'Arial, Helvetica, sans-serif';

const SITE_HOST = SITE_URL.replace(/^https?:\/\/(www\.)?/, '');

export function escapeEmail(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string
  );
}

// ---- building blocks (each returns an HTML string) ---------------------------

/** A body paragraph. `html` is trusted markup (escape user text first). */
export function emailP(html: string, extra = ''): string {
  return `<p style="margin:0 0 14px;${extra}">${html}</p>`;
}

/** Plain text someone typed in the admin, as body paragraphs: escaped, blank
 *  lines split paragraphs, single newlines are line breaks. */
export function emailPlainText(text: string): string {
  return escapeEmail(text.replace(/\r\n?/g, '\n').trim())
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((paragraph) => emailP(paragraph.replace(/\n/g, '<br>')))
    .join('');
}

/** A side note ("or paste this link"): a paragraph whose long URLs can wrap. */
export function emailSmall(html: string): string {
  return emailP(html, 'word-break:break-word;');
}

/** A label above a section ("Their note"). */
export function emailOverline(label: string): string {
  return emailP(`<strong>${escapeEmail(label)}</strong>`, 'margin-bottom:4px;');
}

/** A text link, in the mail client's own link colour. */
export function emailLink(href: string, label: string): string {
  return `<a href="${escapeEmail(href)}">${label}</a>`;
}

/** The email's main action: a bold link on its own line. */
export function emailButton(href: string, label: string): string {
  return emailP(`<strong>${emailLink(href, label)}</strong>`);
}

/** A bulleted list. Items are trusted HTML. */
export function emailList(items: string[]): string {
  const li = items.map((item) => `<li style="margin:0 0 4px;">${item}</li>`).join('');
  return `<ul style="margin:0 0 14px;padding:0 0 0 24px;">${li}</ul>`;
}

/** A label: value list (admin details, show info). Values are trusted HTML. */
export function emailDetails(rows: Array<[string, string]>): string {
  return emailP(rows.map(([label, value]) => `<strong>${escapeEmail(label)}:</strong> ${value}`).join('<br>'));
}

/** An image block (the RSVP flyer). Fluid: never wider than the column. */
export function emailImage(src: string, alt: string, maxWidth = 360): string {
  return emailP(
    `<img src="${escapeEmail(src)}" alt="${escapeEmail(alt)}" width="${maxWidth}" style="display:block;width:100%;max-width:${maxWidth}px;height:auto;border:0;">`
  );
}

// ---- the document ------------------------------------------------------------

export type EmailLayoutOptions = {
  /** The body: built from the blocks above (trusted HTML). */
  body: string;
  /** Inbox preview line; hidden in the email itself. */
  preheader?: string;
  /** "admin" = crew/admin notices: signed as one, no site link. */
  variant?: 'public' | 'admin';
};

export function emailDocument({ body, preheader, variant = 'public' }: EmailLayoutOptions): string {
  const pre = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;">${escapeEmail(preheader)}</div>`
    : '';
  const footer = variant === 'admin' ? ADMIN_FOOTER : emailLink(SITE_URL, SITE_HOST);
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light dark">` +
    `<meta name="supported-color-schemes" content="light dark">` +
    `</head><body>${pre}` +
    `<div style="max-width:640px;font-family:${EMAIL_FONT};font-size:14px;line-height:1.5;">${body}${emailP(footer)}</div>` +
    `</body></html>`
  );
}

// ---- plain text ----------------------------------------------------------------

const ADMIN_FOOTER = 'the Birdhaus · admin notice';

/** The plain-text footer every text part ends with. */
export function emailTextFooter(variant: 'public' | 'admin' = 'public'): string {
  return `\n\n${variant === 'admin' ? ADMIN_FOOTER : SITE_HOST}`;
}
