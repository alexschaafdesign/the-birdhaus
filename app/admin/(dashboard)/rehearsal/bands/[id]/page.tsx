import Link from 'next/link';
import { notFound } from 'next/navigation';
import { bookingUrl, getBand } from '@/lib/rehearsal/bands';
import { bandHistory, bandTotals, displayStatus, repeatLabel, type AdminBooking } from '@/lib/rehearsal/decisions';
import { getRehearsalSettings } from '@/lib/rehearsal/settings';
import GearEdit from '@/components/admin/rehearsal/GearEdit';
import SeriesList from '@/components/rehearsal/SeriesList';
import { listBandSeries } from '@/lib/rehearsal/series-extend';
import { describeEnd, describeRule } from '@/lib/rehearsal/series';
import { chicagoDate, chicagoTime } from '@/lib/rehearsal/availability';
import { money, sessionLabel } from '@/lib/rehearsal/format';
import RehearsalBandEditor from '@/components/admin/rehearsal/RehearsalBandEditor';
import FreeCards from '@/components/rehearsal/FreeCards';
import { bandFree } from '@/lib/rehearsal/free-sessions-data';
import PaymentButtons from '@/components/rehearsal/PaymentButtons';
import PrepayControls from '@/components/admin/rehearsal/PrepayControls';
import { prepayView } from '@/lib/rehearsal/prepay-view';
import CancelBooking from '@/components/admin/rehearsal/CancelBooking';
import TourBadge from '@/components/admin/rehearsal/TourBadge';
import EditBooking from '@/components/admin/rehearsal/EditBooking';
import { ADMIN_TYPE, PageHeader, StatusMark, type StatusTone } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

const STATUS_TONE: Record<string, StatusTone> = {
  confirmed: 'ok',
  pending: 'attention',
  declined: 'problem',
};

export default async function RehearsalBandPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const band = await getBand(id);
  if (!band) notFound();
  const [history, totals, settings, series, free] = await Promise.all([
    bandHistory(id),
    bandTotals(id),
    getRehearsalSettings(),
    listBandSeries(id),
    bandFree(id),
  ]);
  const now = new Date();
  // Coming up: live bookings, soonest first. Past: everything else, newest first.
  const isUpcoming = (b: AdminBooking) => b.endsAt > now && ['confirmed', 'pending'].includes(displayStatus(b, now));
  const groups: Array<[string, AdminBooking[], string]> = [
    ['Coming up', history.filter(isUpcoming).reverse(), 'Nothing booked.'],
    ['Past and cancelled', history.filter((b) => !isUpcoming(b)), 'No past bookings yet.'],
  ];

  return (
    <main className="mx-auto max-w-6xl space-y-10 px-4 pt-8 pb-16 sm:px-8">
      <div>
        <p className="text-body-3 mb-4">
          <Link href="/admin/rehearsal/bands" className={ADMIN_TYPE.link}>
            ← All rehearsal bands
          </Link>
        </p>
        <PageHeader overline="Rehearsal · Band" title={band.name} />
      </div>

      <section className="grid gap-4 sm:grid-cols-4">
        {[
          ['Sessions played', String(totals.sessions)],
          ['Coming up', String(totals.upcoming)],
          ...(settings.paymentsEnabled
            ? [
                ['Paid', money(totals.paidCents)],
                ['Outstanding', money(totals.outstandingCents)],
              ]
            : [
                ['Paid', String(totals.paidSessions)],
                ['Waiting on payment', String(totals.waitingSessions)],
              ]),
        ].map(([label, value]) => (
          <div key={label} className="border border-surface-ink px-4 py-3">
            <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>{label}</p>
            <p className="text-header-3 font-bold tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>Free sessions</h2>
        {free.eligible ? (
          <>
            <p className="text-body-3">Every 3 sessions marked paid earn a free one of the same length. The band sees this too.</p>
            <FreeCards cards={free.cards} />
          </>
        ) : (
          <p className="text-body-3 text-surface-ink/60">
            Not counted: this band {band.comped ? 'is comped' : 'has a special rate'}.
          </p>
        )}
      </section>

      {groups.map(([title, list, none]) => (
        <section key={title} className="space-y-3">
          <h2 className={ADMIN_TYPE.heading}>{title}</h2>
          {list.length === 0 ? (
            <p className="text-body-3 text-surface-ink/60">{none}</p>
          ) : (
            <ul className="divide-y divide-surface-ink/20 border border-surface-ink text-body-3">
              {list.map((b) => {
                const status = displayStatus(b, now);
                const tour = b.kind === 'tour';
                return (
                  <li key={b.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                    <span className="w-24 text-surface-ink/60">{b.catalogueId}</span>
                    <span className="min-w-56 font-bold">{sessionLabel(b.startsAt, b.endsAt)}</span>
                    <span className="w-24">
                      <StatusMark tone={STATUS_TONE[status] ?? 'neutral'}>{status}</StatusMark>
                    </span>
                    {tour && <TourBadge />}
                    {settings.paymentsEnabled && !tour && <span>{money(b.priceCents)}</span>}
                    {status === 'confirmed' && b.paymentStatus === 'unpaid' && free.willBeFree.includes(b.id) && (
                      <span className="text-data-caption-13 text-surface-ink/70">Free once the 3 before it are paid</span>
                    )}
                    {repeatLabel(b) && <span className="text-data-caption-13 text-surface-ink/70">↻ {repeatLabel(b)}</span>}
                    {b.declineReason && <span className="text-surface-ink/60">“{b.declineReason}”</span>}
                    {!tour && (status === 'confirmed' || status === 'pending') && (
                      <GearEdit id={b.id} options={settings.gearOptions} gearNeeded={b.gearNeeded} gearNotes={b.gearNotes} />
                    )}
                    {b.prepay && (status === 'confirmed' || status === 'pending' || status === 'cancelled') && (
                      <PrepayControls view={prepayView(b, now)} />
                    )}
                    {status === 'confirmed' && !tour && (
                      <span className="ml-auto">
                        <PaymentButtons id={b.id} status={b.paymentStatus} method={b.paymentMethod} provider={b.paymentProvider} />
                      </span>
                    )}
                    {status === 'confirmed' && (
                      <EditBooking
                        id={b.id}
                        label={sessionLabel(b.startsAt, b.endsAt)}
                        date={chicagoDate(b.startsAt)}
                        from={chicagoTime(b.startsAt)}
                        to={chicagoTime(b.endsAt)}
                        note={b.note}
                      />
                    )}
                    {status === 'confirmed' && (
                      <CancelBooking id={b.id} label={sessionLabel(b.startsAt, b.endsAt)} started={b.startsAt <= now} cardRefund={b.cardCents ? money(b.cardCents) : null} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}

      <RehearsalBandEditor
        band={{
          id: band.id,
          name: band.name,
          contactName: band.contactName,
          email: band.email,
          phone: band.phone,
          notes: band.notes,
          rateNotes: band.rateNotes,
          comped: band.comped,
          prepay: band.prepay,
          specialRate: band.specialRateCents === null ? '' : (band.specialRateCents / 100).toFixed(band.specialRateCents % 100 ? 2 : 0),
          doorCode: band.doorCode,
          archived: band.archived,
          url: band.token ? bookingUrl(band.token) : null,
          gear: [band.defaultGearNeeded.join(', '), band.defaultGearNotes].filter(Boolean).join(' — '),
        }}
      />

      {series.length > 0 && (
        <section className="space-y-3">
          <h2 className={ADMIN_TYPE.heading}>Repeating bookings</h2>
          <div className="border border-surface-ink">
            <SeriesList
              series={series.map((s) => ({
                id: s.id,
                label: `${describeRule(chicagoDate(s.anchor), s.freq)} · ${describeEnd(s.rule)}`,
                status: s.status,
                endsOn: s.endsOn,
                upcoming: s.upcoming.map((d) => d.toISOString()),
              }))}
              endpoint="/api/admin/rehearsal/series/{id}/end"
              cutoffHours={null}
              look="admin"
            />
          </div>
        </section>
      )}
    </main>
  );
}
