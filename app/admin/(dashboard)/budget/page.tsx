import Link from 'next/link';
import type { ReactNode } from 'react';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { loadYearActuals } from '@/lib/budget/actuals-data';
import { EXPENSE_LINES, INCOME_LINES, net, sumMonths, totalExpenses, totalIncome, type Lines } from '@/lib/budget/actuals';
import { ADMIN_TABLE, ADMIN_TYPE, PageHeader, StatusMark } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

// Money → Budget: the year's operating actuals by budget line and month —
// shows (from settlements) and rehearsals. Gear and the expense ledger stay
// out on purpose. The plan (budget + variance) comes next; this page is the
// actuals side, so its numbers can be checked against the settlements first.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dollars(cents: number): string {
  const abs = Math.round(Math.abs(cents) / 100).toLocaleString('en-US');
  return cents < 0 ? `($${abs})` : `$${abs}`;
}

const num = `${ADMIN_TABLE.num} px-3 py-2`;
const dash = <span className="text-surface-ink/40">—</span>;

export default async function BudgetPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const now = new Date();
  const today = chicagoDate(now);
  const thisYear = Number(today.slice(0, 4));
  const thisMonth = today.slice(0, 7);
  const sp = await searchParams;
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : thisYear;

  const { months, unsettled } = await loadYearActuals(year, today, now);
  const total = sumMonths(months);
  const future = (month: string) => month > thisMonth;

  const cell = (cents: number, month: string, strong?: boolean) => {
    return (
      <td key={month} className={`${num} ${strong ? 'font-bold' : ''} ${month === thisMonth ? 'bg-surface-paper-shade' : ''}`}>
        {future(month) && cents === 0 ? '' : cents === 0 ? dash : dollars(cents)}
      </td>
    );
  };

  const row = (key: string, label: ReactNode, pick: (l: Lines) => number, strong?: boolean) => {
    const t = pick(total.lines);
    return (
      <tr key={key} className={`border-surface-ink/20 border-b ${strong ? 'font-bold' : ''}`}>
        <th scope="row" className={`px-3 py-2 text-left whitespace-nowrap ${strong ? 'font-bold' : 'font-normal'}`}>
          {label}
        </th>
        {months.map((m) => cell(pick(m.lines), m.month, strong))}
        <td className={`${num} font-bold`}>{t === 0 ? dash : dollars(t)}</td>
      </tr>
    );
  };

  const group = (label: string) => (
    <tr>
      <th colSpan={14} scope="colgroup" className={`${ADMIN_TYPE.overline} px-3 pt-5 pb-1 text-left text-surface-ink/60`}>
        {label}
      </th>
    </tr>
  );

  const countRow = (label: string, pick: (m: (typeof months)[number]) => number, t: number) => (
    <tr className="border-surface-ink/20 border-b text-surface-ink/70">
      <th scope="row" className="px-3 py-2 text-left font-normal whitespace-nowrap">
        {label}
      </th>
      {months.map((m) => (
        <td key={m.month} className={`${num} ${m.month === thisMonth ? 'bg-surface-paper-shade' : ''}`}>
          {future(m.month) && pick(m) === 0 ? '' : pick(m)}
        </td>
      ))}
      <td className={`${num} font-bold`}>{t}</td>
    </tr>
  );

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Money"
        title={`Operating actuals ${year}`}
        description={
          <>
            What shows and rehearsals actually brought in and cost, by month, on the lines of the 2027 budget sheet. Shows come from their{' '}
            <Link href="/admin/settlements" className={ADMIN_TYPE.link}>
              settlements
            </Link>{' '}
            in the month of the show; rehearsals are played sessions at their{' '}
            <Link href="/admin/income" className={ADMIN_TYPE.link}>
              Rehearsal Income
            </Link>{' '}
            value. Gear and other expenses aren&apos;t here.
          </>
        }
        actions={
          <nav aria-label="Year" className="flex gap-4 text-body-3">
            {[year - 1, year + 1].map((y) => (
              <Link key={y} href={`?year=${y}`} className={ADMIN_TYPE.link}>
                {y < year ? `← ${y}` : `${y} →`}
              </Link>
            ))}
          </nav>
        }
      />

      <section className="grid gap-4 sm:grid-cols-3">
        {(
          [
            ['Income', totalIncome(total.lines)],
            ['Operating costs', totalExpenses(total.lines)],
            ['Net', net(total.lines)],
          ] as const
        ).map(([label, cents]) => (
          <div key={label} className="border border-surface-ink px-4 py-3">
            <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>{label}</p>
            <p className={`text-header-3 font-bold tabular-nums ${label === 'Net' && cents < 0 ? 'text-accent-red' : ''}`}>{dollars(cents)}</p>
          </div>
        ))}
      </section>

      {(unsettled.length > 0 || total.owedCents > 0) && (
        <section className="space-y-2 text-body-3">
          {unsettled.length > 0 && (
            <div className="space-y-1">
              <p>
                <StatusMark tone="attention">
                  {unsettled.length} played show
                  {unsettled.length === 1 ? '' : 's'} not settled
                </StatusMark>{' '}
                <span className={ADMIN_TYPE.muted}>Their door counts $0 until the settlement is filled in; costs already on it count.</span>
              </p>
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {unsettled.map((s) => (
                  <li key={s.id}>
                    <Link href={`/admin/shows/${s.id}/settlement`} className={ADMIN_TYPE.link}>
                      {new Date(`${s.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} · {s.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {total.owedCents > 0 && (
            <p>
              <StatusMark tone="attention">{dollars(total.owedCents)} rehearsal still owed</StatusMark>{' '}
              <span className={ADMIN_TYPE.muted}>
                Played, not marked paid. It&apos;s in the rehearsal line;{' '}
                <Link href="/admin/income?month=all&cell=owed" className={ADMIN_TYPE.link}>
                  see who
                </Link>
                .
              </span>
            </p>
          )}
        </section>
      )}

      <div className="overflow-x-auto border border-surface-ink">
        <table className="text-body-3 w-full min-w-[64rem] border-collapse">
          <thead>
            <tr className="border-b-2 border-surface-ink">
              <th className={`${ADMIN_TYPE.overline} px-3 py-2 text-left`}>Line</th>
              {months.map((m, i) => (
                <th
                  key={m.month}
                  className={`${ADMIN_TYPE.overline} px-3 py-2 text-right ${m.month === thisMonth ? 'bg-surface-paper-shade' : ''} ${future(m.month) ? 'text-surface-ink/40' : ''}`}
                >
                  {MONTHS[i]}
                </th>
              ))}
              <th className={`${ADMIN_TYPE.overline} px-3 py-2 text-right`}>Year</th>
            </tr>
          </thead>
          <tbody>
            {group('Income')}
            {INCOME_LINES.map(({ key, label }) => row(key, label, (l) => l[key]))}
            {row('total-income', 'Total income', totalIncome, true)}

            {group('Operating costs')}
            {EXPENSE_LINES.filter(({ key }) => key !== 'redirect' || total.lines.redirect !== 0).map(({ key, label }) => row(key, label, (l) => l[key]))}
            {row('total-costs', 'Total operating costs', totalExpenses, true)}

            <tr>
              <td colSpan={14} className="h-3" />
            </tr>
            <tr className="border-t-2 border-surface-ink">
              <th scope="row" className="px-3 py-2 text-left font-bold">
                Net
              </th>
              {months.map((m) => {
                const n = net(m.lines);
                return (
                  <td key={m.month} className={`${num} font-bold ${n < 0 ? 'text-accent-red' : ''} ${m.month === thisMonth ? 'bg-surface-paper-shade' : ''}`}>
                    {future(m.month) && n === 0 ? '' : n === 0 ? dash : dollars(n)}
                  </td>
                );
              })}
              <td className={`${num} font-bold ${net(total.lines) < 0 ? 'text-accent-red' : ''}`}>{dollars(net(total.lines))}</td>
            </tr>

            {group('Volume')}
            {countRow('Shows settled', (m) => m.shows, total.shows)}
            {countRow('Rehearsal sessions', (m) => m.sessions, total.sessions)}
          </tbody>
        </table>
      </div>
    </main>
  );
}
