import Link from 'next/link';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { money } from '@/lib/producing/shared';
import { listPrivateEvents } from '@/lib/private-events/data';
import PrivateEventsLedger from '@/components/admin/private-events/PrivateEventsLedger';
import { ADMIN_TYPE, PageHeader } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

// Money → Private events: what each private event brought in, one line per
// event. They count toward the Budget's Private events line in the month of
// the event.

export default async function PrivateEventsPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const today = chicagoDate(new Date());
  const raw = Number((await searchParams).year);
  const year = Number.isInteger(raw) && raw >= 2020 && raw <= 2100 ? raw : Number(today.slice(0, 4));
  const events = await listPrivateEvents(year);
  const total = events.reduce((t, x) => t + x.amountCents, 0);

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Money"
        title={`Private events ${year}`}
        description={
          <>
            What each private event brought in. They count toward the{' '}
            <Link href={`/admin/budget?year=${year}`} className={ADMIN_TYPE.link}>
              Budget
            </Link>{' '}
            in the month of the event.
          </>
        }
        actions={
          <nav aria-label="Year" className="flex gap-4">
            {[year - 1, year + 1].map((y) => (
              <Link key={y} href={`?year=${y}`} className={ADMIN_TYPE.link}>
                {y < year ? `← ${y}` : `${y} →`}
              </Link>
            ))}
          </nav>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Income in {year}</p>
          <p className="text-header-3 font-bold tabular-nums">{money(total)}</p>
        </div>
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Events</p>
          <p className="text-header-3 font-bold tabular-nums">{events.length}</p>
        </div>
      </section>

      <PrivateEventsLedger key={year} events={events} today={today} />
    </main>
  );
}
