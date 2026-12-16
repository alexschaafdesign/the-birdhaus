import Link from 'next/link';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { money } from '@/lib/producing/shared';
import { nextLabel } from '@/lib/songhaus/shared';
import { latestLabel, listSonghaus } from '@/lib/songhaus/data';
import SonghausLedger from '@/components/admin/songhaus/SonghausLedger';
import { ADMIN_TYPE, PageHeader } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

// Money → Songhaus: donations from each Songhaus event (Song-a-day editions,
// SAD-###), one line per event. They count toward the Budget's Songhaus line
// in the month of the event.

export default async function SonghausPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const today = chicagoDate(new Date());
  const thisYear = Number(today.slice(0, 4));
  const raw = Number((await searchParams).year);
  const year = Number.isInteger(raw) && raw >= 2020 && raw <= 2100 ? raw : thisYear;
  const [entries, latest] = await Promise.all([listSonghaus(year), latestLabel()]);
  const total = entries.reduce((t, x) => t + x.amountCents, 0);

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Money"
        title={`Songhaus ${year}`}
        description={
          <>
            Donations from each Songhaus event. They count toward the{' '}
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

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Donations in {year}</p>
          <p className="text-header-3 font-bold tabular-nums">{money(total)}</p>
        </div>
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Events</p>
          <p className="text-header-3 font-bold tabular-nums">{entries.length}</p>
        </div>
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Average per event</p>
          <p className="text-header-3 font-bold tabular-nums">{entries.length ? money(Math.round(total / entries.length)) : '—'}</p>
        </div>
      </section>

      <SonghausLedger key={year} entries={entries} today={today} suggested={nextLabel(latest)} />
    </main>
  );
}
