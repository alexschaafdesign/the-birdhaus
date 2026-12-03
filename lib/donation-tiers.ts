import { sql } from './db';

// A show's online donation tiers ($10 / $20 / $30 …), as both the RSVP form
// and the /tickets page offer them. Each one opens a fresh Square checkout
// through /shows/[id]/checkout?tier=<cents>&qty=<n>.
export type DonationTier = { amountCents: number; name: string };

// "Reduced donation ($10)" -> "Reduced donation"; the amount is shown separately.
export function tierName(label: string): string {
  return label.replace(/\s*\(\$\d+(?:\.\d{2})?\)\s*$/, '').trim() || label;
}

// "$20" (whole dollars drop the cents).
export function dollars(cents: number): string {
  return (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
  });
}

// The tiers a buyer can actually start a checkout for: a catalog variation to
// mint a fresh link from (production), or a stored link as the dev fallback.
export async function getDonationTiers(showId: number): Promise<DonationTier[]> {
  const rows = await sql<{ tierLabel: string; amountCents: number }[]>`
    select tier_label as "tierLabel", amount_cents as "amountCents"
    from show_square_links
    where show_id = ${showId} and (square_variation_id is not null or url is not null)
    order by amount_cents
  `;
  // One per amount (the checkout route resolves a tier by its amount).
  const seen = new Set<number>();
  return rows
    .filter((r) => !seen.has(r.amountCents) && seen.add(r.amountCents))
    .map((r) => ({ amountCents: r.amountCents, name: tierName(r.tierLabel) }));
}

// The most tickets one checkout may cover: 10, or what's left under the
// show's online cap (never below 1).
export function maxCheckoutQty(remaining: number | null): number {
  return remaining !== null ? Math.min(10, Math.max(1, remaining)) : 10;
}

// True when the show's ticket link is our own /tickets page (Birdhaus Square
// tickets), as opposed to a legacy direct link or nothing.
export function isOwnTicketsUrl(url: string | undefined): boolean {
  return Boolean(url && /\/tickets\/?$/.test(url));
}
