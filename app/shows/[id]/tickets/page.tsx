import { findShowSlugIgnoringCase, getShowById, getShowBySlug, getTicketAvailability, slugForShowParam } from '@/lib/shows';
import { notFound, permanentRedirect } from 'next/navigation';
import { headers } from 'next/headers';
import Link from 'next/link';
import type { Metadata } from 'next';
import { broadcastDate } from '@/lib/catalogue';
import { isStaging, outboundAllowed } from '@/lib/staging';
import { SiteFrame } from '@/components/night/SiteFrame';
import { Panel, StatusNotice } from '@/components/night/NightParts';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { FORM } from '@/components/night/form';
import { TierCheckoutForm } from '@/components/night/TierCheckoutForm';
import { doorTierOrder, isDoorMode } from '@/lib/door-mode';
import { rsvpRefSecret, verifyRsvpRef } from '@/lib/rsvp-ref';
import { getDonationTiers, maxCheckoutQty } from '@/lib/donation-tiers';

// Donation-tier picker (2027 frame). Ticket URL points here; each button opens
// that tier's Square checkout. Kept dynamic so it always reflects the current
// Square links. States, top to bottom: cancelled / postponed (StatusNotice in
// place of everything), checkout disabled (off production), checkout error,
// only-N-left, sold out, no tiers yet, the tiers. ?door=1 on the night itself
// (the door sign's QR code, lib/door-mode) is its own short version: no cap, no
// advance copy, $20 first.
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const slug = await slugForShowParam((await params).id);
  const show = await getShowBySlug(slug);
  if (!show) return {};
  return { title: `Donate — ${show.title}`, robots: { index: false } };
}

export default async function TicketsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout_error?: string; sold_out?: string; left?: string; checkout?: string; qty?: string; r?: string; door?: string }>;
}) {
  // The segment is a catalogue id or an old slug (Phase 3 turns slugs into
  // 308s to the id); the ticket code below still keys on the slug.
  const slug = await slugForShowParam((await params).id);
  const show = await getShowBySlug(slug);
  if (!show) {
    // A case-only mismatch (old capitalised link) → 308 to the stored slug,
    // keeping the query (checkout_error / sold_out / left banners).
    const canonical = await findShowSlugIgnoringCase(slug);
    if (canonical && canonical !== slug) {
      const qs = new URLSearchParams(
        Object.entries(await searchParams).filter((e): e is [string, string] => typeof e[1] === 'string')
      ).toString();
      permanentRedirect(`/shows/${encodeURIComponent(canonical)}/tickets${qs ? `?${qs}` : ''}`);
    }
    notFound();
  }

  // The page header, the same in every state: back to the night, then the
  // night's title and date.
  const head = (
    <section className="flex flex-col gap-3">
      <Link
        href={`/shows/${show.catalogueId}`}
        className={`${FORM.link} text-ui-nav-item-14 w-fit tracking-[--spacing(0.25)] uppercase`}
      >
        ← {show.catalogueId}
      </Link>
      <p className="text-data-overline-11 text-accent-red font-bold tracking-[--spacing(0.625)] uppercase">
        Donate
      </p>
      <h1 className="text-header-2 max-w-3xl leading-[1.1] font-bold break-words uppercase">{show.title}</h1>
      <p className="text-data-spec-12 uppercase">{broadcastDate(show.date)}</p>
    </section>
  );

  // Cancelled or postponed: no buy buttons — the show page's notice instead,
  // with the new date's tickets for a postponed show. Returns before any of the
  // ticket logic below runs (the /checkout route refuses these shows too).
  if (show.status !== 'scheduled') {
    const next = show.status === 'postponed' && show.rescheduledTo ? await getShowById(show.rescheduledTo) : null;
    const nextPublic = next && next.announced ? next : null;
    return (
      <SiteFrame stats={null} navPath="/shows">
        {head}
        <StatusNotice
          status={show.status}
          newDate={
            nextPublic ? { id: nextPublic.catalogueId, date: nextPublic.date, tickets: Boolean(nextPublic.ticketUrl) } : null
          }
          ticketsClosed
        />
      </SiteFrame>
    );
  }

  // Set when /checkout couldn't mint a Square link and bounced the buyer back
  // here (the tier forms open in a new tab, so the banner lands in that tab).
  // `left` is set when /checkout turned a buyer away because they asked for more
  // than remain; the sold-out state itself is derived from live availability below.
  // `checkout=disabled` is where /checkout sends everyone off production
  // (lib/staging.ts); ignored on production, where checkout runs.
  const { checkout_error: checkoutError, left: leftParam, checkout, qty: qtyParam, r: refParam, door: doorParam } =
    await searchParams;
  // A signed RSVP reference from an emailed donate link (lib/rsvp-ref): passed
  // on to checkout only if it's genuine and for this show.
  const refSecret = rsvpRefSecret();
  const verifiedRef = refSecret ? verifyRsvpRef(refParam, refSecret) : null;
  const rsvpRef = verifiedRef && verifiedRef.showId === Number(show.id) ? refParam : undefined;
  // The party size from the RSVP (success panel / confirmation email link):
  // every tier's quantity starts there instead of at 1.
  const partySize = Number.parseInt(qtyParam ?? '', 10);
  const defaultQty = Number.isInteger(partySize) && partySize > 0 ? partySize : 1;
  const host = (await headers()).get('host');
  const checkoutDisabled = checkout === 'disabled' && !outboundAllowed(host);

  const disabledNotice = checkoutDisabled && (
    <div role="status" className={`${FORM.notice} flex max-w-2xl flex-col gap-1`}>
      <p className="font-bold uppercase">Online donations disabled on {isStaging(host) ? 'staging' : 'this deploy'}</p>
      <p>Donating online only works on thebirdhaus.org. Nothing was charged and Square wasn&apos;t contacted.</p>
    </div>
  );

  // Someone standing at the door with their phone. Checkout re-checks the time
  // window itself.
  if (isDoorMode(doorParam, show.date)) {
    const doorTiers = doorTierOrder(await getDonationTiers(show.id));
    return (
      <SiteFrame stats={null} navPath="/shows">
        <section className="flex flex-col gap-2">
          <p className="text-data-overline-11 text-accent-red font-bold tracking-[--spacing(0.625)] uppercase">
            Tonight at the door
          </p>
          <h1 className="text-header-3 max-w-3xl leading-[1.1] font-bold break-words uppercase">{show.title}</h1>
        </section>
        {disabledNotice}
        {checkoutError && (
          <div role="alert" className={`${FORM.error} flex max-w-2xl flex-col gap-1`}>
            <p className="font-bold">Sorry, that didn&apos;t go through to Square.</p>
            <p>Nothing was charged. Please try again, or use Venmo or cash.</p>
          </div>
        )}
        <section className="flex max-w-2xl flex-col gap-2">
          {doorTiers.length === 0 ? (
            <p className="text-body-3 leading-normal">
              Card donations aren&apos;t set up for tonight. Venmo and cash both work.
            </p>
          ) : (
            <>
              <p className="text-body-3 leading-normal">Pay what you can. Suggested donation is $20.</p>
              <ul className="border-surface-ink/20 flex flex-col border-t">
                {doorTiers.map((tier) => (
                  <li key={tier.amountCents} className="border-surface-ink/20 border-b">
                    <TierCheckoutForm
                      action={`/shows/${show.slug}/checkout`}
                      name={tier.name}
                      amountCents={tier.amountCents}
                      maxQty={maxCheckoutQty(null)}
                      defaultQty={1}
                      door
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </SiteFrame>
    );
  }

  // Online ticket cap (null when the show is uncapped).
  const availability = await getTicketAvailability(show.id, show.ticketLimit ?? null);
  const capped = availability.limit !== null;
  const remaining = availability.remaining;

  // Each tier a buyer can start a checkout for; nothing when the cap is reached.
  const soldOut = availability.soldOut;
  const tiers = soldOut ? [] : await getDonationTiers(show.id);

  // Cap the qty selector to what's left (never above 10, always at least 1).
  const maxQty = maxCheckoutQty(capped ? remaining : null);

  return (
    <SiteFrame stats={null} navPath="/shows">
      {head}

      {disabledNotice}

      {checkoutError && (
        <div role="alert" className={`${FORM.error} flex max-w-2xl flex-col gap-1`}>
          <p className="font-bold">Sorry — we couldn&apos;t start your donation just now.</p>
          <p>
            It&apos;s not you. Please try again in a minute, or pay what you can at the door — cash, Venmo, and
            card all work. We&apos;ve been notified and are on it.
          </p>
        </div>
      )}

      {leftParam !== undefined && !soldOut && (
        <div role="alert" className={`${FORM.error} flex max-w-2xl flex-col gap-1`}>
          <p className="font-bold">Almost full online.</p>
          <p>
            Only {leftParam} spot{leftParam === '1' ? '' : 's'} left online — please lower the quantity to{' '}
            {leftParam} or fewer. You can always pay what you can at the door.
          </p>
        </div>
      )}

      {soldOut ? (
        <Panel label="Online spots full">
          <p className="text-body-3 max-w-2xl leading-normal">
            Online spots are full for this show. You can still pay what you can at the door — cash, Venmo, and
            card all work. Come early; entry is first come, first served.
          </p>
        </Panel>
      ) : (
        <section className="flex max-w-2xl flex-col gap-4">
          <SectionHeader label="Choose your donation" rule="none" />
          <p className="text-body-3 leading-normal">
            No ticket is required for entry: donate online now, or pay what you can at the door. Pick whatever
            works for you.
          </p>
          {availability.highDemand && (
            <p className="text-body-3 leading-normal">
              More people have RSVP&apos;d than we have room for, so a free RSVP doesn&apos;t hold a spot. An
              advance donation does.
            </p>
          )}
          {capped && remaining !== null && (
            <p className="text-body-3 text-accent-red font-bold">
              {remaining} spot{remaining === 1 ? '' : 's'} left online.
            </p>
          )}
          {tiers.length === 0 ? (
            <p className="text-body-3 leading-normal">
              Online donations aren&apos;t open for this show yet — check back soon, or pay what you can at the
              door.
            </p>
          ) : (
            <ul className="border-surface-ink/20 flex flex-col border-t">
              {tiers.map((tier) => (
                <li key={tier.amountCents} className="border-surface-ink/20 border-b">
                  <TierCheckoutForm
                    action={`/shows/${show.slug}/checkout`}
                    name={tier.name}
                    amountCents={tier.amountCents}
                    maxQty={maxQty}
                    defaultQty={defaultQty}
                    rsvpRef={rsvpRef}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </SiteFrame>
  );
}
