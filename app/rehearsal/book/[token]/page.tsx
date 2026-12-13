import type { Metadata } from 'next';
import { cache } from 'react';
import { SITE_NAME } from '@/lib/site';
import { SiteFrame } from '@/components/night/SiteFrame';
import { SectionHeader } from '@/components/ui/SectionHeader';
import BookingView, { type BookingViewProps } from '@/components/rehearsal/BookingView';
import { getBandByToken } from '@/lib/rehearsal/bands';
import { getRehearsalSettings } from '@/lib/rehearsal/settings';
import { loadAvailability } from '@/lib/rehearsal/availability-data';
import { addDays, chicagoDate, forBand, weekdayOf } from '@/lib/rehearsal/availability';
import { bandFree } from '@/lib/rehearsal/free-sessions-data';
import { bandPaymentLabel, dueText } from '@/lib/rehearsal/payment-label';
import { isCleared, owedCents } from '@/lib/rehearsal/prepay';
import { shortDay, timeRange } from '@/lib/rehearsal/format';
import { canBandChange, listBandBookings, listBandPast } from '@/lib/rehearsal/requests';
import { TOUR_MINUTES, canBandCancel, paymentMethodsOffered } from '@/lib/rehearsal/request-rules';
import { listBandSeries } from '@/lib/rehearsal/series-extend';
import { describeEnd, describeRule } from '@/lib/rehearsal/series';

export const dynamic = 'force-dynamic';

// One lookup per request, shared by the link preview and the page.
const bandFor = cache((token: string) => getBandByToken(token));

// A band's private booking page. The link is the access (no login), so keep
// it out of indexes and never send it on as a Referer. The link preview
// (iMessage etc.) names the band, so a pasted link reads as theirs; it says
// nothing anyone holding the link can't already see on the page. No og:url,
// so the token isn't repeated in the tags.
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const band = await bandFor((await params).token);
  const base: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };
  if (!band) return { ...base, title: 'Book the rehearsal space' };
  const title = `${band.name} · Rehearsal calendar`;
  const description = `${band.contactName ? `${band.contactName}, here's` : "Here's"} ${band.name}'s private link to book rehearsal time at the BIRDHAUS: pick open times on the calendar.`;
  return {
    ...base,
    title,
    description,
    openGraph: { type: 'website', siteName: SITE_NAME, title: `${title} · ${SITE_NAME}`, description },
    twitter: { card: 'summary', title: `${title} · ${SITE_NAME}`, description },
  };
}

const CONTACT_EMAIL = process.env.ADMIN_NOTIFY_EMAIL || 'alex@thebirdhaus.org';

export default async function RehearsalBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const { token } = await params;
  const band = await bandFor(token);

  if (!band) {
    return (
      <SiteFrame stats={null}>
        <section aria-labelledby="inactive" className="text-body-3 flex max-w-xl flex-col gap-3 leading-normal">
          <SectionHeader id="inactive" label="Rehearsal booking" />
          <p>This booking link isn&apos;t active any more.</p>
          <p>
            If you&apos;re a band that rehearses here, email{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-accent-red underline underline-offset-4">
              {CONTACT_EMAIL}
            </a>{' '}
            for a fresh link.
          </p>
        </section>
      </SiteFrame>
    );
  }

  const now = new Date();
  const today = chicagoDate(now);
  const sunday = addDays(today, -weekdayOf(today)); // calendar weeks run Sunday–Saturday
  const bookings = await listBandBookings(band.id);
  // Change requests still waiting, keyed by the confirmed booking they'd
  // replace. They show under that booking (with Withdraw), not as rows.
  const byId = new Map(bookings.map((b) => [b.id, b]));
  const waitingFor = new Map(
    bookings
      .filter(
        (b) =>
          b.status === 'pending' &&
          b.expiresAt > now &&
          b.replacesBookingId !== null &&
          byId.get(b.replacesBookingId)?.status === 'confirmed',
      )
      .map((b) => [b.replacesBookingId!, b]),
  );
  const waitingIds = new Set([...waitingFor.values()].map((b) => b.id));
  // Not worth a row: a withdrawn or superseded change, and an original that
  // a change replaced (moved, or a request swapped for a new one).
  const hidden = new Set(
    bookings
      .filter(
        (b) =>
          b.status === 'cancelled' &&
          (b.replacesBookingId !== null ||
            bookings.some((x) => x.replacesBookingId === b.id && (x.status === 'confirmed' || x.status === 'pending'))),
      )
      .map((b) => b.id),
  );
  const changeable = bookings.filter((b) => canBandChange(b, now) && !waitingFor.has(b.id) && !waitingIds.has(b.id));
  const [settings, { availability, freeIgnoring }, series, past, free] = await Promise.all([
    getRehearsalSettings(),
    loadAvailability({ viewerBandId: band.id, fromDate: sunday, now, freeIgnoring: changeable.map((b) => b.id) }),
    listBandSeries(band.id, now),
    listBandPast(band.id),
    bandFree(band.id),
  ]);
  // Paying through Square first: what each session still costs (0 = nothing).
  const owed = (b: { prepay: boolean; paymentStatus: string; priceCents: number; paidCents: number; kind?: string; status?: string }) =>
    owedCents({ kind: 'rehearsal', status: 'confirmed', ...b, bandComped: band.comped });
  const payLabel = (b: (typeof past)[number] | (typeof bookings)[number]) =>
    bandPaymentLabel({ ...b, owedCents: owed(b) }, { noCharge: band.comped, willBeFree: free.willBeFree, now });
  const view = forBand(availability);
  const minFree = Math.min(...settings.allowedLengths) * 60_000;
  const spans = (list: Array<{ start: Date; end: Date }>, min = minFree) =>
    list.filter((f) => f.end.getTime() - f.start.getTime() >= min).map((f) => ({ start: f.start.toISOString(), end: f.end.toISOString() }));

  // The address only while they have a confirmed booking that hasn't ended.
  // The door code needs a confirmed rehearsal: Alex lets a tour in himself.
  const liveBookings = bookings.filter((b) => b.status === 'confirmed' && b.endsAt > now);
  // One they still have to pay for doesn't open either yet.
  const letIn = liveBookings.filter((b) => isCleared({ ...b, bandComped: band.comped }));
  const hasLiveSession = letIn.some((b) => b.kind === 'rehearsal');
  const toPay = [...past, ...bookings]
    .filter((b) => owed(b) > 0 && !b.venmoKey && !free.willBeFree.includes(b.id))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((b) => ({
      id: b.id,
      catalogueId: b.catalogueId,
      when: `${shortDay(b.startsAt)} · ${timeRange(b.startsAt, b.endsAt)}`,
      owedCents: owed(b),
      due: `Pay ${dueText(b.startsAt, b.dueAt, now)}`,
      late: !b.dueAt || b.dueAt <= now,
    }));

  // Venmo they say they've sent, one entry per payment, until Alex checks it.
  const sent = new Map<string, { key: string; cents: number; when: string[] }>();
  for (const b of [...past, ...bookings]) {
    if (!b.venmoKey || owed(b) === 0) continue;
    const s = sent.get(b.venmoKey) ?? { key: b.venmoKey, cents: 0, when: [] };
    sent.set(b.venmoKey, { ...s, cents: s.cents + (b.venmoCents ?? 0), when: [...s.when, `${shortDay(b.startsAt)} · ${timeRange(b.startsAt, b.endsAt)}`] });
  }

  const props: BookingViewProps = {
    token,
    bandName: band.name,
    doorCode: band.doorCode && hasLiveSession ? band.doorCode : null,
    address: settings.address.trim() && letIn.length > 0 ? settings.address.trim() : null,
    contactEmail: CONTACT_EMAIL,
    today,
    days: view.days.map((d) => ({
      date: d.date,
      window: d.window ? { start: d.window.start.toISOString(), end: d.window.end.toISOString() } : null,
      // Down to tour length; the page hides stretches too short for what's being booked.
      free: spans(d.free, Math.min(minFree, TOUR_MINUTES * 60_000)),
      own: d.own.map((o) => ({ bookingId: o.bookingId, start: o.start.toISOString(), end: o.end.toISOString(), state: o.state, kind: byId.get(o.bookingId)?.kind ?? 'rehearsal' })),
    })),
    startStepMinutes: settings.startStepMinutes,
    allowedLengths: settings.allowedLengths,
    bufferMinutes: settings.bufferMinutes,
    rates:
      settings.estimatesEnabled && !settings.paymentsEnabled
        ? { rateHourlyCents: settings.rateHourlyCents, ratePackages: settings.ratePackages }
        : null,
    bookings: bookings
      .filter((b) => !waitingIds.has(b.id) && !hidden.has(b.id))
      .map((b) => {
        const waiting = waitingFor.get(b.id);
        const free = freeIgnoring.get(b.id);
        return {
      id: b.id,
      kind: b.kind,
      catalogueId: b.catalogueId,
      start: b.startsAt.toISOString(),
      end: b.endsAt.toISOString(),
      status: b.status,
      payment: b.kind === 'rehearsal' && b.status === 'confirmed' ? payLabel(b) : null,
      priceCents: b.priceCents,
      gearNeeded: b.gearNeeded,
      gearNotes: b.gearNotes,
      note: b.note,
      declineReason: b.declineReason,
      repeatLabel: b.repeatLabel,
      expiresAt: b.expiresAt.toISOString(),
      canCancel: canBandCancel(b, now, settings.cancelCutoffHours),
      // Its day's open time if it moved (its own time counts as free); null = can't change.
      changeFree: changeable.some((c) => c.id === b.id) ? spans(free ?? []) : null,
      pendingChange: waiting
        ? { id: waiting.id, start: waiting.startsAt.toISOString(), end: waiting.endsAt.toISOString(), note: waiting.note }
        : null,
        };
      }),
    toPay,
    venmoSent: [...sent.values()],
    venmoHandle: settings.venmoHandle,
    paysOnline: band.prepay && !band.comped,
    onlineRateCents: band.prepay && !band.comped ? band.specialRateCents : null,
    justPaid: (await searchParams).paid === '1',
    freeCards: free.cards,
    past: past.map((b) => ({
      id: b.id,
      catalogueId: b.catalogueId,
      start: b.startsAt.toISOString(),
      end: b.endsAt.toISOString(),
      payment: payLabel(b),
    })),
    paymentsEnabled: settings.paymentsEnabled,
    priceCents: settings.priceCents,
    repeatPriceCents: settings.repeatPriceCents ?? settings.priceCents,
    windowEnd: view.windowEnd.toISOString(),
    cancelCutoffHours: settings.cancelCutoffHours,
    pendingExpiryDays: settings.pendingExpiryDays,
    gearOptions: settings.gearOptions,
    paymentMethods: paymentMethodsOffered(settings),
    defaultGearNeeded: band.defaultGearNeeded.filter((g) => settings.gearOptions.includes(g)),
    defaultGearNotes: band.defaultGearNotes,
    series: series.map((s) => ({
      id: s.id,
      label: `${describeRule(chicagoDate(s.anchor), s.freq)} · ${describeEnd(s.rule)}`,
      status: s.status,
      endsOn: s.endsOn,
      upcoming: s.upcoming.map((d) => d.toISOString()),
    })),
  };

  return (
    <SiteFrame stats={null}>
      <BookingView {...props} />
    </SiteFrame>
  );
}
