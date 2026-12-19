// lib/square.ts — best-effort sync of a Birdhaus show to a Square Catalog EVENT
// item plus one Payment Link per donation tier. Gated behind SQUARE_SYNC_ENABLED
// and defaults OFF: there is no Square Sandbox support for the Catalog API, so
// local dev must never hit the live API by accident.
//
// Env (loaded from .env.local for local dev / one-off scripts; in Next/Vercel
// the file is absent and these come from the platform):
//   SQUARE_ACCESS_TOKEN     - Bearer token
//   SQUARE_LOCATION_ID      - location for the payment-link orders
//   SQUARE_VENUE_ADDRESS_ID - existing catalog ADDRESS id, reused as-is (never recreated)
//   SQUARE_SYNC_ENABLED     - "true" to actually call Square; anything else = skip

import { sql } from './db';
import type { PurchaseChannel } from './door-mode';
import { parseLocalTime, wallTimeToUtc } from './local-time';
import { logBlocked, outboundAllowed } from './staging';

try {
  // Populate process.env from .env.local when running locally. In production the
  // file is absent and env is already injected, so swallow the ENOENT.
  process.loadEnvFile('.env.local');
} catch {
  // no .env.local here — rely on the already-present process.env
}

const SQUARE_VERSION = '2026-07-15';
const SQUARE_BASE = 'https://connect.squareup.com';
const EVENT_TIME_ZONE = 'America/Chicago';
const EVENT_DURATION_HOURS = 4; // matches the confirmed real item (7pm doors -> 11pm end)

// Donation tiers are hardcoded constants for this slice — Postgres has no
// per-show price/cover concept yet.
const TIERS = [
  { key: 'reduced', label: 'Reduced donation ($10)', amountCents: 1000 },
  { key: 'standard', label: 'Standard donation ($20)', amountCents: 2000 },
  { key: 'topTier', label: 'Top-tier donation ($30)', amountCents: 3000 },
] as const;

export type ShowInput = {
  id: number | string;
  title: string;
  date: string; // YYYY-MM-DD, the local venue date
  doors_time?: string | null;
  show_time?: string | null;
  flyer?: string | null; // public image URL; uploaded to Square as the item photo
};

export type ShowTierResult = {
  tierLabel: string;
  amountCents: number;
  variationId: string;
  paymentLinkId: string;
  orderId: string | null;
  url: string | null;
};

export type SyncShowResult = {
  itemId: string;
  imageId: string | null;
  tiers: ShowTierResult[];
};

type CatalogImageResponse = {
  image?: { id: string };
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`[square] missing required env ${name}`);
  return value;
}

type CatalogUpsertResponse = {
  id_mappings?: { client_object_id: string; object_id: string }[];
};

type PaymentLinkResponse = {
  payment_link?: { id: string; order_id?: string; url?: string };
};

async function squareFetch<T>(path: string, init: RequestInit, token: string): Promise<T> {
  // Backstop behind isSquareSyncEnabled(): nothing but a production deploy
  // (lib/staging.ts) writes to the live Square account. Reads pass.
  const method = (init.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && !outboundAllowed()) {
    logBlocked('square', { method, path: path.split('?')[0] });
    throw new Error(`[square] ${method} ${path} blocked: Square writes are production-only`);
  }
  const res = await fetch(`${SQUARE_BASE}${path}`, {
    ...init,
    headers: {
      'Square-Version': SQUARE_VERSION,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`[square] ${init.method ?? 'GET'} ${path} failed: ${res.status} ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

// Fetch a show flyer by URL and upload the raw bytes to Square as a catalog
// IMAGE, attached to `itemId` as its primary photo. Square requires the actual
// bytes (not a URL); shows.flyer is a public CDN URL, so we just stream it.
async function uploadFlyer(itemId: string, flyerUrl: string, showId: number | string, token: string): Promise<string> {
  if (!outboundAllowed()) {
    logBlocked('square', { method: 'POST', path: '/v2/catalog/images' });
    throw new Error('[square] flyer upload blocked: Square writes are production-only');
  }
  const img = await fetch(flyerUrl);
  if (!img.ok) throw new Error(`[square] could not fetch flyer ${flyerUrl}: ${img.status}`);
  const bytes = new Uint8Array(await img.arrayBuffer());
  const contentType = img.headers.get('content-type') ?? 'image/png';

  const form = new FormData();
  form.append(
    'request',
    new Blob(
      [
        JSON.stringify({
          idempotency_key: `show-image-${showId}`,
          object_id: itemId,
          is_primary: true,
          image: { type: 'IMAGE', id: '#flyer', image_data: { caption: 'Show flyer' } },
        }),
      ],
      { type: 'application/json' },
    ),
  );
  form.append('file', new Blob([bytes], { type: contentType }), 'flyer');

  // Not squareFetch: multipart must NOT carry a JSON Content-Type — fetch sets
  // the multipart boundary itself when given a FormData body.
  const res = await fetch(`${SQUARE_BASE}/v2/catalog/images`, {
    method: 'POST',
    headers: { 'Square-Version': SQUARE_VERSION, Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    throw new Error(`[square] image upload failed: ${res.status} ${await res.text()}`);
  }
  const data = (await res.json()) as CatalogImageResponse;
  if (!data.image?.id) throw new Error('[square] image upload returned no image id');
  return data.image.id;
}

function computeEventWindow(show: ShowInput): { startAt: string; endAt: string } {
  // The confirmed real item used the 7pm doors time as the event start, so
  // prefer doors_time and fall back to show_time.
  const local = parseLocalTime(show.doors_time) ?? parseLocalTime(show.show_time);
  if (!local) {
    throw new Error(`[square] show ${show.id} has no parseable doors_time/show_time for the event start`);
  }
  const start = wallTimeToUtc(show.date, local.hour, local.minute, EVENT_TIME_ZONE);
  const end = new Date(start.getTime() + EVENT_DURATION_HOURS * 3_600_000);
  return { startAt: start.toISOString(), endAt: end.toISOString() };
}

export async function syncShowToSquare(show: ShowInput): Promise<SyncShowResult | undefined> {
  if (!isSquareSyncEnabled()) {
    console.log('[square] sync disabled, skipping');
    return;
  }

  try {
    const token = requireEnv('SQUARE_ACCESS_TOKEN');
    const locationId = requireEnv('SQUARE_LOCATION_ID');
    const addressId = requireEnv('SQUARE_VENUE_ADDRESS_ID');

    const { startAt, endAt } = computeEventWindow(show);

    // 1) One batch-upsert: an EVENT item carrying the three donation-tier variations.
    const ITEM_TMP = '#show-item';
    const catalogBody = {
      idempotency_key: `show-catalog-${show.id}`,
      batches: [
        {
          objects: [
            {
              type: 'ITEM',
              id: ITEM_TMP,
              item_data: {
                name: show.title,
                product_type: 'EVENT',
                event: {
                  start_at: startAt,
                  end_at: endAt,
                  event_location_time_zone: EVENT_TIME_ZONE,
                  event_location_types: ['IN_PERSON'],
                  address_id: addressId,
                  all_day_event: false,
                },
                variations: TIERS.map((t) => ({
                  type: 'ITEM_VARIATION',
                  id: `#tier-${t.key}`,
                  item_variation_data: {
                    item_id: ITEM_TMP,
                    name: t.label,
                    pricing_type: 'FIXED_PRICING',
                    price_money: { amount: t.amountCents, currency: 'USD' },
                  },
                })),
              },
            },
          ],
        },
      ],
    };

    const catalogRes = await squareFetch<CatalogUpsertResponse>(
      '/v2/catalog/batch-upsert',
      { method: 'POST', body: JSON.stringify(catalogBody) },
      token,
    );

    const mappings: Record<string, string> = {};
    for (const m of catalogRes.id_mappings ?? []) {
      mappings[m.client_object_id] = m.object_id;
    }
    const itemId = mappings[ITEM_TMP];
    if (!itemId) throw new Error('[square] batch-upsert returned no item id mapping');

    // 2) One Payment Link per tier (Order Checkout mode).
    const tiers: ShowTierResult[] = [];
    for (const t of TIERS) {
      const variationId = mappings[`#tier-${t.key}`];
      if (!variationId) throw new Error(`[square] no variation id mapping for tier ${t.key}`);
      const linkRes = await squareFetch<PaymentLinkResponse>(
        '/v2/online-checkout/payment-links',
        {
          method: 'POST',
          body: JSON.stringify({
            idempotency_key: `show-link-${show.id}-${t.key}`,
            order: {
              location_id: locationId,
              line_items: [{ catalog_object_id: variationId, quantity: '1' }],
            },
          }),
        },
        token,
      );
      const link = linkRes.payment_link;
      if (!link?.id) throw new Error(`[square] payment-link create returned no link id for tier ${t.key}`);
      tiers.push({
        tierLabel: t.label,
        amountCents: t.amountCents,
        variationId,
        paymentLinkId: link.id,
        orderId: link.order_id ?? null,
        url: link.url ?? null,
      });
    }

    // 3) Attach the flyer as the item photo if the show has one. Absent flyers
    // are fine — the caller can attach one later via attachShowFlyerToSquare.
    const imageId = show.flyer ? await uploadFlyer(itemId, show.flyer, show.id, token) : null;

    return { itemId, imageId, tiers };
  } catch (err) {
    // Add context, then let it propagate — the caller decides whether a Square
    // failure should block anything (the show handler treats it as best-effort).
    console.error(`[square] sync failed for show ${show.id}`, err);
    throw err;
  }
}

// Whether Square writes are turned on in this environment. Off by default so
// local dev never hits the live Catalog API (no Sandbox support for it), and
// off on anything but a production deploy whatever SQUARE_SYNC_ENABLED says —
// previews and staging carry the live token (lib/staging.ts).
export function isSquareSyncEnabled(): boolean {
  return process.env.SQUARE_SYNC_ENABLED === 'true' && outboundAllowed();
}

export type FreshPaymentLink = { url: string; paymentLinkId: string; orderId: string | null };

// Mint a FRESH single-use Square payment link for one catalog variation, on
// demand (one per checkout click). API-generated payment links are single-use
// ONLY: a link is bound to its order and, after the first purchase, permanently
// shows that order's "payment confirmed" receipt to everyone. The API cannot
// create reusable links (only the Square Dashboard can). So instead of storing
// three static links per show, `/shows/[id]/checkout` calls this per click
// and 302s the buyer to the fresh link — unlimited buyers, and the order keeps
// its catalog `catalog_object_id` so the Square webhook still matches by variation.
// Returns undefined when Square sync is disabled (dev); throws on API error.
export async function createTierPaymentLink(
  variationId: string,
  quantity = 1,
  // From an RSVP (lib/rsvp-ref): Square's email field starts filled in, and the
  // order is tagged so the webhook can link it. From the door sign
  // (lib/door-mode): tagged 'door', with Cash App Pay on, as the sign says.
  from?: { buyerEmail?: string | null; referenceId?: string | null; cashApp?: boolean },
): Promise<FreshPaymentLink | undefined> {
  if (!isSquareSyncEnabled()) return;
  const token = requireEnv('SQUARE_ACCESS_TOKEN');
  const locationId = requireEnv('SQUARE_LOCATION_ID');
  // Square's hosted checkout can't offer a quantity selector to the buyer, so the
  // count is baked into the order here (chosen on our /tickets page). Clamp to a
  // sane 1..10 — quantity doesn't affect the webhook's matching, which goes by variation.
  const qty = Math.min(Math.max(Math.trunc(quantity) || 1, 1), 10);
  const create = (cashApp: boolean) =>
    squareFetch<PaymentLinkResponse>(
      '/v2/online-checkout/payment-links',
      {
        method: 'POST',
        body: JSON.stringify({
          // Unique per click → a distinct order, i.e. a genuinely fresh link each
          // time (a stable key would just return the same single-use link again).
          idempotency_key: crypto.randomUUID(),
          order: {
            location_id: locationId,
            line_items: [{ catalog_object_id: variationId, quantity: String(qty) }],
            ...(from?.referenceId ? { reference_id: from.referenceId.slice(0, 40) } : {}),
          },
          // Square leaves Cash App Pay off unless it's asked for.
          ...(cashApp
            ? {
                checkout_options: {
                  accepted_payment_methods: { apple_pay: true, google_pay: true, cash_app_pay: true, afterpay_clearpay: false },
                },
              }
            : {}),
          ...(from?.buyerEmail ? { pre_populated_data: { buyer_email: from.buyerEmail.slice(0, 256) } } : {}),
        }),
      },
      token,
    );
  let res: PaymentLinkResponse;
  if (from?.cashApp) {
    try {
      res = await create(true);
    } catch (e) {
      // If Cash App Pay is what Square objects to, they can still pay by card.
      console.warn('[square] door checkout with Cash App Pay failed, trying without', e);
      res = await create(false);
    }
  } else {
    res = await create(false);
  }
  const link = res.payment_link;
  if (!link?.url) throw new Error('[square] on-demand payment-link create returned no url');
  return { url: link.url, paymentLinkId: link.id, orderId: link.order_id ?? null };
}

// Delete a payment link (also cancels its draft order). Used by the checkout
// canary so daily test links don't accumulate in Square. No-op when sync is
// disabled — there's nothing live to delete.
export async function deletePaymentLink(paymentLinkId: string): Promise<void> {
  if (!isSquareSyncEnabled()) return;
  const token = requireEnv('SQUARE_ACCESS_TOKEN');
  await squareFetch<Record<string, never>>(
    `/v2/online-checkout/payment-links/${encodeURIComponent(paymentLinkId)}`,
    { method: 'DELETE' },
    token,
  );
}

// A one-off payment link with our own lines and prices (rehearsal sessions: no
// catalog items, so a show never matches one). `redirectUrl` is where Square
// sends the buyer after paying. Undefined when Square is off; throws on error.
export async function createCustomPaymentLink(v: {
  lines: { name: string; amountCents: number }[];
  redirectUrl: string;
  buyerEmail?: string;
  note: string;
}): Promise<{ url: string; paymentLinkId: string; orderId: string } | undefined> {
  if (!isSquareSyncEnabled()) return;
  const token = requireEnv('SQUARE_ACCESS_TOKEN');
  const locationId = requireEnv('SQUARE_LOCATION_ID');
  const create = (cashApp: boolean) =>
    squareFetch<PaymentLinkResponse>(
      '/v2/online-checkout/payment-links',
      {
        method: 'POST',
        body: JSON.stringify({
          idempotency_key: crypto.randomUUID(),
          order: {
            location_id: locationId,
            line_items: v.lines.map((l) => ({
              name: l.name.slice(0, 500),
              quantity: '1',
              base_price_money: { amount: l.amountCents, currency: 'USD' },
            })),
          },
          checkout_options: {
            redirect_url: v.redirectUrl,
            allow_tipping: false,
            ask_for_shipping_address: false,
            // Square leaves Cash App Pay off unless it's asked for.
            ...(cashApp
              ? { accepted_payment_methods: { apple_pay: true, google_pay: true, cash_app_pay: true, afterpay_clearpay: false } }
              : {}),
          },
          ...(v.buyerEmail ? { pre_populated_data: { buyer_email: v.buyerEmail } } : {}),
          payment_note: v.note.slice(0, 500),
        }),
      },
      token,
    );
  let res: PaymentLinkResponse;
  try {
    res = await create(true);
  } catch (e) {
    // If Cash App Pay is what Square objects to, they can still pay by card.
    console.warn('[square] payment link with Cash App Pay failed, trying without', e);
    res = await create(false);
  }
  const link = res.payment_link;
  if (!link?.url || !link.order_id) throw new Error('[square] payment-link create returned no url or order id');
  return { url: link.url, paymentLinkId: link.id, orderId: link.order_id };
}

// Sends money back the way a payment came in (card or Cash App). `key` must be the same when
// retrying the same refund, so Square never makes it twice. Throws on error.
// Square usually answers PENDING; the webhook says how it ended.
export async function refundPayment(v: {
  paymentId: string;
  amountCents: number;
  key: string;
  reason: string;
}): Promise<{ refundId: string; status: string }> {
  if (!isSquareSyncEnabled()) throw new Error('[square] refunds are off here');
  const { refund } = await squareFetch<{ refund?: { id?: string; status?: string } }>(
    '/v2/refunds',
    {
      method: 'POST',
      body: JSON.stringify({
        idempotency_key: v.key,
        payment_id: v.paymentId,
        amount_money: { amount: v.amountCents, currency: 'USD' },
        reason: v.reason.slice(0, 192),
      }),
    },
    requireEnv('SQUARE_ACCESS_TOKEN'),
  );
  if (!refund?.id) throw new Error('[square] refund returned no id');
  return { refundId: refund.id, status: refund.status ?? 'PENDING' };
}

export type CompletedPayment = { paymentId: string; amountCents: number; paidAt: string | null };

// The completed payment on an order, or null while it's unpaid. Read-only.
export async function findOrderPayment(orderId: string): Promise<CompletedPayment | null> {
  const token = requireEnv('SQUARE_ACCESS_TOKEN');
  const { order } = await squareFetch<{ order?: { tenders?: { id?: string; payment_id?: string }[] } }>(
    `/v2/orders/${encodeURIComponent(orderId)}`,
    { method: 'GET' },
    token,
  );
  for (const t of order?.tenders ?? []) {
    const id = t.payment_id ?? t.id;
    if (!id) continue;
    const { payment } = await squareFetch<{
      payment?: { id?: string; status?: string; amount_money?: { amount?: number }; created_at?: string };
    }>(`/v2/payments/${encodeURIComponent(id)}`, { method: 'GET' }, token);
    if (payment?.id && payment.status === 'COMPLETED') {
      return { paymentId: payment.id, amountCents: payment.amount_money?.amount ?? 0, paidAt: payment.created_at ?? null };
    }
  }
  return null;
}

export type RetrievedOrderLine = {
  catalogObjectId: string | null;
  quantity: number;
  // The line's total in cents (Square's total_money — includes quantity).
  // null only if Square ever omits it; callers fall back to the payment total.
  totalCents: number | null;
};

// Retrieve one order: its line items (the webhook maps a payment back to a
// show by their catalog variation ids) and its reference_id (checkout tags an
// order that came from an RSVP `rsvp:<id>`, lib/rsvp-ref). Read-only, so it
// doesn't check SQUARE_SYNC_ENABLED. Throws on API error so the webhook can 500
// and let Square retry.
export async function retrieveOrder(
  orderId: string,
): Promise<{ lines: RetrievedOrderLine[]; referenceId: string | null }> {
  const token = requireEnv('SQUARE_ACCESS_TOKEN');
  const data = await squareFetch<{
    order?: {
      reference_id?: string;
      line_items?: {
        catalog_object_id?: string;
        quantity?: string;
        total_money?: { amount?: number };
      }[];
    };
  }>(
    `/v2/orders/${encodeURIComponent(orderId)}`,
    { method: 'GET' },
    token,
  );
  const lines = (data.order?.line_items ?? []).map((li) => ({
    catalogObjectId: li.catalog_object_id ?? null,
    // Square sends quantity as a string; clamp garbage to 1.
    quantity: Math.max(1, Math.trunc(Number(li.quantity)) || 1),
    totalCents: Number.isFinite(li.total_money?.amount) ? Number(li.total_money!.amount) : null,
  }));
  return { lines, referenceId: data.order?.reference_id ?? null };
}

export type ShowPurchaseMatches = {
  // Keyed by the RSVP's lowercased email; only includes RSVPs with a matching
  // purchase (by their own email or their manually-linked buyer_email).
  purchasesByEmail: Record<string, { totalCents: number; count: number; quantity: number }>;
  // Advance buyers whose email didn't match any RSVP (typo or different address).
  unmatchedBuyers: { email: string; amountCents: number; quantity: number; purchasedAt: string }[];
  // Lowercased emails of RSVPs that have at least one matching purchase.
  paidEmails: Set<string>;
};

export type RsvpMatchInput = { email: string; buyerEmail?: string | null };

// Matches this show's ticket purchases to a set of RSVP emails. Shared by the
// RSVPs tab, the door kiosk and the "email RSVPs who haven't bought" flow. Reads
// our own records (ticket_purchases, written by the Square webhook), the same
// source as the Shows list and Settlement. Refunded payments don't count.
export async function getShowPurchaseMatches(
  showId: number,
  rsvps: RsvpMatchInput[],
): Promise<ShowPurchaseMatches> {
  const purchases = await sql<
    { email: string | null; amountCents: number; quantity: number; purchasedAt: string; channel: PurchaseChannel }[]
  >`
    select buyer_email as email, amount_cents as "amountCents", quantity, channel,
      to_char(coalesce(payment_created_at, created_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "purchasedAt"
    from ticket_purchases
    where show_id = ${showId} and status = 'completed'
    order by coalesce(payment_created_at, created_at) desc
  `;

  // Map both the RSVP's own email and its manually-linked buyer_email to the
  // RSVP's canonical (lowercased) email, so purchases land under the RSVP either way.
  const canonicalByEmail = new Map<string, string>();
  for (const r of rsvps) {
    const canonical = r.email.trim().toLowerCase();
    if (!canonical) continue;
    canonicalByEmail.set(canonical, canonical);
    const alt = r.buyerEmail?.trim().toLowerCase();
    if (alt && !canonicalByEmail.has(alt)) canonicalByEmail.set(alt, canonical);
  }
  const purchasesByEmail: Record<string, { totalCents: number; count: number; quantity: number }> = {};
  const unmatchedBuyers: { email: string; amountCents: number; quantity: number; purchasedAt: string }[] = [];
  const paidEmails = new Set<string>();

  for (const p of purchases) {
    const canonical = canonicalByEmail.get(p.email?.toLowerCase() ?? '');
    if (canonical) {
      const cur = purchasesByEmail[canonical] ?? { totalCents: 0, count: 0, quantity: 0 };
      purchasesByEmail[canonical] = {
        totalCents: cur.totalCents + p.amountCents,
        count: cur.count + 1,
        quantity: cur.quantity + p.quantity,
      };
      paidEmails.add(canonical);
    } else if (p.channel !== 'door') {
      // A door donor was never expected to have an RSVP, so nothing to match.
      unmatchedBuyers.push({
        email: p.email ?? '(no email)',
        amountCents: p.amountCents,
        quantity: p.quantity,
        purchasedAt: p.purchasedAt,
      });
    }
  }

  return { purchasesByEmail, unmatchedBuyers, paidEmails };
}

// Attach a show's flyer to an already-created Square item, for the "created the
// links before a flyer existed" case. Idempotent per show (stable image key).
export async function attachShowFlyerToSquare(show: ShowInput, itemId: string): Promise<string> {
  if (!show.flyer) throw new Error(`[square] show ${show.id} has no flyer to attach`);
  const token = requireEnv('SQUARE_ACCESS_TOKEN');
  try {
    return await uploadFlyer(itemId, show.flyer, show.id, token);
  } catch (err) {
    console.error(`[square] flyer attach failed for show ${show.id}`, err);
    throw err;
  }
}
