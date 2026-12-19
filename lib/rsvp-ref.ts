// Ties a Square ticket checkout back to the RSVP it came from, so the purchase
// matches that RSVP even when the buyer pays under another email (a wallet
// address, a typo, a work address).
//
// The reference travels two ways and is read at /shows/<id>/checkout:
//   - a cookie (bh_rsvp_<showId>) set when someone RSVPs, so the same browser
//     carries it to checkout later, whichever page they come back through;
//   - `?r=<ref>` on emailed donate links (confirmation email, RSVP blasts),
//     passed on by /tickets to checkout.
// Checkout prefills Square's email field with the RSVP email and tags the order
// `rsvp:<id>`; the Square webhook reads that tag and, when the paying email
// differs, links it as the RSVP's buyer_email (what "match to RSVP" does by hand).
//
// ref = "<rsvpId>.<showId>.<HMAC>". Signed so nobody can tag their order to
// someone else's RSVP by editing a number. The key is derived from
// ADMIN_SESSION_SECRET with its own purpose label, so a ref can't double as any
// other token. No email in it: emails don't belong in URLs. PURE given the
// secret: tested.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type RsvpRef = { rsvpId: number; showId: number };

export const RSVP_REF_COOKIE_MAX_AGE = 120 * 24 * 3600;

export function rsvpRefCookieName(showId: number): string {
  return `bh_rsvp_${showId}`;
}

function mac(body: string, secret: string): string {
  const key = createHash('sha256').update(`rsvp-ref:v1:${secret}`).digest();
  return createHmac('sha256', key).update(body).digest('base64url').slice(0, 22);
}

export function signRsvpRef({ rsvpId, showId }: RsvpRef, secret: string): string {
  const body = `${rsvpId}.${showId}`;
  return `${body}.${mac(body, secret)}`;
}

export function verifyRsvpRef(token: string | null | undefined, secret: string): RsvpRef | null {
  if (!token || token.length > 80) return null;
  const m = /^(\d{1,12})\.(\d{1,12})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!m) return null;
  const expected = Buffer.from(mac(`${m[1]}.${m[2]}`, secret));
  const given = Buffer.from(m[3]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { rsvpId: Number(m[1]), showId: Number(m[2]) };
}

// The Square order's reference_id (max 40 chars) for an RSVP, and back.
export function rsvpOrderReference(rsvpId: number): string {
  return `rsvp:${rsvpId}`;
}

export function rsvpIdFromOrderReference(ref: string | null | undefined): number | null {
  const m = /^rsvp:(\d{1,12})$/.exec(ref ?? '');
  return m ? Number(m[1]) : null;
}

// null when the secret isn't set (e.g. a local build without it): the RSVP
// reference is a nicety, so every caller carries on without one.
export function rsvpRefSecret(): string | null {
  return process.env.ADMIN_SESSION_SECRET || null;
}
