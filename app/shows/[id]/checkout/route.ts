import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sql } from '@/lib/db';
import { claimAlertSlot, sendAdminAlertEmail } from '@/lib/alerts';
import { createTierPaymentLink, isSquareSyncEnabled } from '@/lib/square';
import { getTicketAvailability, slugForShowParam } from '@/lib/shows';
import { DOOR_ORDER_REFERENCE, isDoorMode } from '@/lib/door-mode';
import { logBlocked, outboundAllowed } from '@/lib/staging';
import {
  RSVP_REF_COOKIE_MAX_AGE,
  rsvpOrderReference,
  rsvpRefCookieName,
  rsvpRefSecret,
  verifyRsvpRef,
} from '@/lib/rsvp-ref';

// On-demand Square checkout. Square API payment links are single-use — a stored
// link shows a "payment confirmed" receipt to everyone after its first sale — so
// rather than sending buyers to a static per-tier link, the /tickets buttons
// point here and we mint a fresh link per click, then 302 to it. Unlimited
// buyers, and the order keeps the tier's catalog variation so the Square webhook
// still reconciles who paid.
//
// The tier is identified by amount (cents) so we resolve the show's catalog
// variation server-side — we never trust a variation id supplied in the URL.
export const dynamic = 'force-dynamic';

// Off the production site (staging, previews, local dev — lib/staging.ts) nobody
// reaches Square: no minted link, and not the stored-link fallback below either,
// since stored links are the live account's. Checked first, before any lookup:
// back to the tickets page, which shows a "checkout disabled" banner.
function checkoutDisabled(request: Request, id: string): NextResponse {
  logBlocked('checkout', { show: id });
  const back = new URL(`/shows/${encodeURIComponent(id)}/tickets?checkout=disabled`, request.url);
  if (new URL(request.url).searchParams.get('door') === '1') back.searchParams.set('door', '1');
  return NextResponse.redirect(back, 302);
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!outboundAllowed(request.headers.get('host'))) {
    return checkoutDisabled(request, (await params).id);
  }
  // The segment is a catalogue id or an old slug; the checkout code below
  // keys on the slug, unchanged.
  const slug = await slugForShowParam((await params).id);
  const searchParams = new URL(request.url).searchParams;
  const amount = Number(searchParams.get('tier'));
  if (!Number.isInteger(amount) || amount <= 0) {
    return NextResponse.json({ error: 'Invalid tier' }, { status: 400 });
  }
  // Guard, in front of the ticket logic below: a cancelled or postponed show
  // sells nothing. Back to its page, which carries the notice (and, when
  // postponed, the link to the new date's tickets).
  const [gate] = await sql<{ catalogueId: string; status: string; date: string }[]>`
    select catalogue_id as "catalogueId", status, date::text as date from shows where slug = ${slug} limit 1
  `;
  if (gate && gate.status !== 'scheduled') {
    return NextResponse.redirect(new URL(`/shows/${gate.catalogueId}?tickets=closed`, request.url), 302);
  }

  // From the door sign's QR code, on the night (lib/door-mode): no online cap,
  // no RSVP link, and the order is tagged as a door donation.
  const door = gate ? isDoorMode(searchParams.get('door'), gate.date) : false;

  // Optional party size chosen on /tickets. Square's checkout page has no quantity
  // field, so we bake it into the order. Clamp to 1..10 (createTierPaymentLink also
  // clamps); default to 1 when absent or garbage.
  const qtyRaw = Number(searchParams.get('qty'));
  const quantity = Number.isInteger(qtyRaw) && qtyRaw > 0 ? Math.min(qtyRaw, 10) : 1;

  const [row] = await sql<
    { showId: number; ticketLimit: number | null; variationId: string | null; url: string | null }[]
  >`
    select s.id as "showId", s.ticket_limit as "ticketLimit",
           l.square_variation_id as "variationId", l.url
    from show_square_links l
    join shows s on s.id = l.show_id
    where s.slug = ${slug} and l.amount_cents = ${amount}
    order by l.id desc
    limit 1
  `;
  if (!row) {
    return NextResponse.json({ error: 'Ticket tier not found' }, { status: 404 });
  }

  // Enforce the online ticket cap (if the show has one) BEFORE minting a Square
  // link, so a sold-out show never sends anyone to a checkout page. Best-effort
  // soft cap: Square's hosted checkout completes the sale later, so simultaneous
  // buyers can still slip past a near-full cap — acceptable at this scale.
  if (!door && typeof row.ticketLimit === 'number') {
    const { remaining } = await getTicketAvailability(row.showId, row.ticketLimit);
    if (remaining !== null && remaining < quantity) {
      const back = new URL(`/shows/${slug}/tickets`, request.url);
      back.searchParams.set(remaining <= 0 ? 'sold_out' : 'left', String(Math.max(0, remaining)));
      // Keep an emailed link's RSVP reference for the retry.
      const r = searchParams.get('r');
      if (r) back.searchParams.set('r', r);
      return NextResponse.redirect(back, 302);
    }
  }

  // Buyer-facing failures land back on the tickets page with a friendly banner
  // (never raw JSON — a real person clicked this).
  const errorRedirect = () =>
    NextResponse.redirect(
      new URL(`/shows/${slug}/tickets?checkout_error=1${door ? '&door=1' : ''}`, request.url),
      302,
    );

  // Dev / Square disabled: there's no live API to mint a link, so fall back to
  // the (possibly single-use) stored link if we have one. Never at the door: a
  // used link shows the second person someone else's receipt.
  if (!isSquareSyncEnabled()) {
    if (door) return errorRedirect();
    if (row.url) return NextResponse.redirect(row.url, 302);
    return NextResponse.json({ error: 'Checkout unavailable' }, { status: 503 });
  }

  if (!row.variationId) {
    return errorRedirect();
  }

  // The RSVP this checkout came from (lib/rsvp-ref): `?r=` from an emailed
  // link, else this browser's cookie from when it RSVP'd. Either must be
  // genuine and for this show. Prefills Square's email and tags the order so
  // the webhook ties the payment to the RSVP whatever email it's made under.
  // Not at the door: that order is tagged 'door' instead.
  const secret = door ? null : rsvpRefSecret();
  // ids come back from Postgres as strings (bigint); refs carry numbers.
  const showId = Number(row.showId);
  const cookieName = rsvpRefCookieName(showId);
  const refParam = searchParams.get('r');
  const fromParam = secret ? verifyRsvpRef(refParam, secret) : null;
  const ref =
    (fromParam?.showId === showId ? fromParam : null) ??
    (secret ? verifyRsvpRef((await cookies()).get(cookieName)?.value, secret) : null);
  let rsvp: { buyerEmail: string; referenceId: string } | undefined;
  if (ref && ref.showId === showId) {
    const [r] = await sql<{ email: string }[]>`
      select email from rsvps where id = ${ref.rsvpId} and show_id = ${showId}
    `;
    if (r) rsvp = { buyerEmail: r.email, referenceId: rsvpOrderReference(ref.rsvpId) };
  }

  try {
    const link = await createTierPaymentLink(
      row.variationId,
      quantity,
      door ? { referenceId: DOOR_ORDER_REFERENCE, cashApp: true } : rsvp,
    );
    if (!link) {
      return errorRedirect();
    }
    const res = NextResponse.redirect(link.url, 302);
    // Came from an emailed link: remember it on this browser too, so a later
    // purchase here is tied to the same RSVP.
    if (rsvp && fromParam?.showId === showId && refParam) {
      res.cookies.set(cookieName, refParam, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: RSVP_REF_COOKIE_MAX_AGE,
      });
    }
    return res;
  } catch (err) {
    console.error(`[square] on-demand checkout failed for ${slug} tier ${amount}`, err);
    // Alert the admin (max one email/hour across all lambdas) — a mint failure
    // here means a real buyer just couldn't buy. Alerting must never mask the
    // buyer-facing redirect, so it gets its own try/catch.
    try {
      if (await claimAlertSlot('checkout-mint-failure')) {
        await sendAdminAlertEmail(`Checkout is failing: could not mint Square link (${slug})`, [
          `Show: ${slug}`,
          `Tier: ${amount}¢ · qty ${quantity}${door ? ' · at the door' : ''}`,
          `Error: ${String(err)}`,
          '',
          'A buyer just hit this. Check Square status and SQUARE_ACCESS_TOKEN.',
          'The daily canary cron may fire too. Throttled to one of these emails per hour.',
        ]);
      }
    } catch (alertErr) {
      console.error('[square] mint-failure alert failed', alertErr);
    }
    return errorRedirect();
  }
}
