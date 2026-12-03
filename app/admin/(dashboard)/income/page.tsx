import Link from 'next/link';
import { getRehearsalSettings } from '@/lib/rehearsal/settings';
import { incomeSessions } from '@/lib/rehearsal/income-data';
import { incomeByMonth, monthRange, rateCardCents, sessionKind, type MonthIncome } from '@/lib/rehearsal/income';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { lengthLabel } from '@/lib/rehearsal/estimate';
import { money, sessionLabel } from '@/lib/rehearsal/format';
import PaymentButtons from '@/components/rehearsal/PaymentButtons';
import { ADMIN_TYPE, PageHeader, StatusMark } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

// Money → Rehearsal Income: what rehearsals should bring in, month by month
// (lib/rehearsal/income.ts). Each session is worth the rate card's price for
// its length, weekly series at 4 for 3; comped sessions and comped bands count
// $0. Internal only: payments stay off, bands see none of this. Shows' money
// stays on Settlements.

const BACK = 3;
const AHEAD = 6;

function monthName(month: string, opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) {
  return new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

const cell = 'px-3 py-2 text-right tabular-nums';
const head = `${ADMIN_TYPE.overline} px-3 py-2 text-right text-surface-ink/60`;

function amount(cents: number) {
  return cents ? money(cents) : <span className="text-surface-ink/40">—</span>;
}

export default async function IncomePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const now = new Date();
  const thisMonth = chicagoDate(now).slice(0, 7);
  const months = monthRange(thisMonth, BACK, AHEAD);
  const sp = await searchParams;
  const open = sp.month && months.includes(sp.month) ? sp.month : thisMonth;

  const [settings, sessions] = await Promise.all([
    getRehearsalSettings(),
    incomeSessions(months[0], months[months.length - 1]),
  ]);
  const rows = incomeByMonth(sessions, months, settings, now);
  const openRow = rows.find((r) => r.month === open)!;
  const openSessions = sessions.filter((s) => s.month === open);
  const owedTotal = rows.reduce((t, r) => t + r.owedCents, 0);
  const ahead = rows.filter((r) => r.month > thisMonth).reduce((t, r) => t + r.expectedCents, 0);

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Money"
        title="Rehearsal Income"
        description={
          <>
            Rehearsals, month by month. Each session is worth the{' '}
            <Link href="/admin/rehearsal/settings" className={ADMIN_TYPE.link}>
              rate card
            </Link>{' '}
            price for its length (weekly regulars at 4 for 3). Comped sessions and comped bands count $0. Only you see
            this.
          </>
        }
      />

      <section className="grid gap-4 sm:grid-cols-3">
        {(
          [
            [`Expected in ${monthName(thisMonth, { month: 'long' })}`, rows.find((r) => r.month === thisMonth)!.expectedCents],
            [`Booked for the next ${AHEAD} months`, ahead],
            ['Still owed (played, not marked paid)', owedTotal],
          ] as const
        ).map(([label, cents]) => (
          <div key={label} className="border border-surface-ink px-4 py-3">
            <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>{label}</p>
            <p className="text-header-3 font-bold tabular-nums">{money(cents)}</p>
          </div>
        ))}
      </section>

      <section className="overflow-x-auto border border-surface-ink">
        <table className="text-body-3 w-full min-w-[44rem] border-collapse">
          <thead>
            <tr className="border-b border-surface-ink">
              <th className={`${head} text-left`}>Month</th>
              <th className={head}>Sessions</th>
              <th className={head}>Expected</th>
              <th className={head}>Received</th>
              <th className={head}>Still owed</th>
              <th className={head}>Coming up</th>
              <th className={head}>Comped</th>
              <th className={head}>Requests</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r: MonthIncome) => {
              const current = r.month === thisMonth;
              const selected = r.month === open;
              return (
                <tr
                  key={r.month}
                  className={`border-b border-surface-ink/20 ${selected ? 'bg-surface-ink/10' : ''} ${r.month < thisMonth ? 'text-surface-ink/70' : ''}`}
                >
                  <td className="px-3 py-2 text-left">
                    <Link href={`?month=${r.month}`} className={`${ADMIN_TYPE.link} ${current ? 'font-bold' : ''}`}>
                      {monthName(r.month)}
                    </Link>
                    {current && <span className="text-data-caption-13 text-surface-ink/60"> · now</span>}
                  </td>
                  <td className={cell}>{r.sessions || <span className="text-surface-ink/40">—</span>}</td>
                  <td className={`${cell} font-bold`}>{amount(r.expectedCents)}</td>
                  <td className={cell}>{amount(r.receivedCents)}</td>
                  <td className={`${cell} ${r.owedCents ? 'text-accent-red font-bold' : ''}`}>{amount(r.owedCents)}</td>
                  <td className={cell}>{amount(r.upcomingCents)}</td>
                  <td className={cell}>{r.compedSessions || <span className="text-surface-ink/40">—</span>}</td>
                  <td className={`${cell} text-surface-ink/60`} title="Waiting for your answer; not in Expected">
                    {r.pendingSessions ? `${r.pendingSessions} · ${money(r.pendingCents)}` : <span className="text-surface-ink/40">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>
          {monthName(open)}: {money(openRow.expectedCents)} expected
        </h2>
        {openSessions.length === 0 ? (
          <p className="text-body-3 text-surface-ink/60">No sessions this month.</p>
        ) : (
          <ul className="text-body-3 divide-y divide-surface-ink/20 border border-surface-ink">
            {openSessions.map((s) => {
              const kind = sessionKind(s);
              const value = rateCardCents(s, settings);
              return (
                <li key={s.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-2">
                  <span className="min-w-56 font-bold">{sessionLabel(s.startsAt, s.endsAt)}</span>
                  <Link href={`/admin/rehearsal/bands/${s.bandId}`} className={`${ADMIN_TYPE.link} min-w-40`}>
                    {s.bandName}
                  </Link>
                  <span className="w-12 text-surface-ink/60">{lengthLabel(s.startsAt, s.endsAt)}</span>
                  <span className="w-28 tabular-nums">
                    {kind === 'charged' ? (
                      money(value)
                    ) : (
                      <span className="text-surface-ink/60">
                        <s>{money(value)}</s> {kind === 'refunded' ? 'refunded' : s.bandComped ? 'band comped' : 'comped'}
                      </span>
                    )}
                  </span>
                  {s.seriesFreq === 'weekly' && <span className="text-data-caption-13 text-surface-ink/60">↻ weekly, 4 for 3</span>}
                  {s.status === 'pending' ? (
                    <span className="ml-auto">
                      <StatusMark tone="attention">request</StatusMark>
                    </span>
                  ) : (
                    <span className="ml-auto">
                      <PaymentButtons id={s.id} status={s.paymentStatus} method={s.paymentMethod} provider={s.paymentProvider} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
