import Link from 'next/link';
import type { ReactNode } from 'react';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { loadYearActuals } from '@/lib/budget/actuals-data';
import { bookedByMonth, getBudget } from '@/lib/budget/plan-data';
import { EXPENSE_LINES, INCOME_LINES, net, sumLines, totalExpenses, totalIncome, type Lines } from '@/lib/budget/actuals';
import { PER_SHOW_ROWS, actualPerShow, forecastByMonth, forecastPlan, monthsDone, monthsSoFar, planByMonth, planPerShow } from '@/lib/budget/plan';
import { ADMIN_TABLE, ADMIN_TYPE, PageHeader, StatusMark, buttonClassName } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

// Money → Budget: the year's operating plan against what actually happened,
// by budget line. Actuals are shows (from settlements) and rehearsals; gear
// and the expense ledger stay out on purpose. The plan is edited at
// /admin/budget/plan (lib/budget/plan.ts).
//
// "So far" is every month through the current one (all of a past year). The
// month table switches between actual, budget, forecast and better/(worse).
//
// Budget vs forecast (migration 139): once a year is locked, "budget" is the
// frozen copy and the live plan becomes the forecast. Until then both read the
// live plan. The forecast is actuals for finished months, then the live plan
// with remaining months raised to what's booked. The per-show check compares
// the budget's per-show figures with what settled shows actually averaged.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
type View = 'actual' | 'budget' | 'forecast' | 'variance';
const VIEWS: { key: View; label: string }[] = [
  { key: 'actual', label: 'Actual' },
  { key: 'budget', label: 'Budget' },
  { key: 'forecast', label: 'Forecast' },
  { key: 'variance', label: 'Better / (worse)' },
];

function dollars(cents: number): string {
  const abs = Math.round(Math.abs(cents) / 100).toLocaleString('en-US');
  return cents < 0 ? `($${abs})` : `$${abs}`;
}

// A budget row: how to read its figure from a month's lines, and whether more
// is better (income, net) or worse (costs) for the variance sign.
interface RowDef {
  key: string;
  label: ReactNode;
  pick: (l: Lines) => number;
  more: 'better' | 'worse';
  strong?: boolean;
}

const num = `${ADMIN_TABLE.num} px-3 py-2`;
const dash = <span className="text-surface-ink/40">—</span>;
const shade = 'bg-surface-paper-shade';

export default async function BudgetPage({ searchParams }: { searchParams: Promise<{ year?: string; view?: string }> }) {
  const now = new Date();
  const today = chicagoDate(now);
  const thisMonth = today.slice(0, 7);
  const sp = await searchParams;
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : Number(today.slice(0, 4));

  const [{ months, unsettled }, { plan, locked, lockedAt }, booked] = await Promise.all([
    loadYearActuals(year, today, now),
    getBudget(year),
    bookedByMonth(year),
  ]);
  const budgetPlan = locked ?? plan; // the frozen copy once locked, else the live plan
  const budget = budgetPlan ? planByMonth(budgetPlan) : null;
  const view: View = budget && (sp.view === 'budget' || sp.view === 'forecast' || sp.view === 'variance') ? sp.view : 'actual';
  const soFar = monthsSoFar(year, today);
  const done = monthsDone(year, today);
  const soFarLabel = soFar === 0 ? 'nothing yet' : soFar === 1 ? 'January' : `Jan–${MONTHS[soFar - 1]}`;
  const lockedLabel = lockedAt?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' });

  const actualLines = months.map((m) => m.lines);
  const actualSoFar = sumLines(actualLines.slice(0, soFar));
  const budgetYear = budget ? sumLines(budget) : null;
  const budgetSoFar = budget ? sumLines(budget.slice(0, soFar)) : null;
  const forecast = plan ? forecastByMonth(actualLines, plan, booked, done) : null;
  const forecastYear = forecast ? sumLines(forecast) : null;
  const forecastCounts = plan ? forecastPlan(plan, booked) : null;
  const forecastLabel =
    done === 0 ? 'Plan with bookings for every month' : done === 12 ? 'All actual' : `Actual through ${MONTHS[done - 1]}, then plan with bookings`;

  // Per-show check: the budget's average show against settled shows so far.
  const settledSoFar = months.slice(0, soFar);
  const settledShows = settledSoFar.reduce((t, m) => t + m.shows, 0);
  const perShowPlan = budgetPlan ? planPerShow(budgetPlan) : null;
  const perShowActual = actualPerShow(sumLines(settledSoFar.map((m) => m.settledLines)), settledShows);
  const plannedShowsSoFar = budgetPlan ? budgetPlan.showsByMonth.slice(0, soFar).reduce((a, b) => a + b, 0) : 0;
  const playedSessions = settledSoFar.reduce((t, m) => t + m.sessions, 0);
  const rehearsalSoFar = settledSoFar.reduce((t, m) => t + m.lines.rehearsal, 0);
  const owedCents = months.reduce((t, m) => t + m.owedCents, 0);

  const rows: RowDef[] = [
    ...INCOME_LINES.map(({ key, label }) => ({ key, label, pick: (l: Lines) => l[key], more: 'better' as const })),
    { key: 'total-income', label: 'Total income', pick: totalIncome, more: 'better', strong: true },
    ...EXPENSE_LINES.filter(({ key }) => key !== 'redirect' || actualLines.some((l) => l.redirect !== 0)).map(({ key, label }) => ({
      key,
      label,
      pick: (l: Lines) => l[key],
      more: 'worse' as const,
    })),
    { key: 'total-costs', label: 'Total operating costs', pick: totalExpenses, more: 'worse', strong: true },
  ];
  const netRow: RowDef = { key: 'net', label: 'Net', pick: net, more: 'better', strong: true };
  const incomeRows = rows.filter((r) => r.more === 'better');
  const costRows = rows.filter((r) => r.more === 'worse');
  const better = (r: RowDef, b: number, a: number) => (r.more === 'better' ? a - b : b - a);

  // What one month cell shows in the current view (null = blank).
  function monthValue(r: RowDef, i: number): number | null {
    const a = r.pick(actualLines[i]);
    if (view === 'budget') return r.pick(budget![i]);
    if (view === 'forecast') return forecast ? r.pick(forecast[i]) : null;
    if (view === 'variance') return i < soFar ? better(r, r.pick(budget![i]), a) : null;
    return i >= soFar && a === 0 ? null : a;
  }
  function yearValue(r: RowDef): number {
    if (view === 'budget') return r.pick(budgetYear!);
    if (view === 'forecast') return forecastYear ? r.pick(forecastYear) : 0;
    if (view === 'variance') return better(r, r.pick(budgetSoFar!), r.pick(actualSoFar));
    return r.pick(actualSoFar);
  }

  const money = (v: number | null, red: boolean) =>
    v === null ? '' : v === 0 ? dash : <span className={red && v < 0 ? 'text-accent-red' : ''}>{dollars(v)}</span>;

  const monthRow = (r: RowDef) => (
    <tr key={r.key} className={`border-surface-ink/20 border-b ${r.strong ? 'font-bold' : ''} ${r.key === 'net' ? 'border-t-2 border-t-surface-ink' : ''}`}>
      <th scope="row" className={`px-3 py-2 text-left whitespace-nowrap ${r.strong ? 'font-bold' : 'font-normal'}`}>
        {r.label}
      </th>
      {MONTHS.map((_, i) => (
        <td key={i} className={`${num} ${months[i].month === thisMonth ? shade : ''}`}>
          {money(monthValue(r, i), view === 'variance' || r.key === 'net')}
        </td>
      ))}
      <td className={`${num} font-bold`}>{money(yearValue(r), view === 'variance' || r.key === 'net')}</td>
    </tr>
  );

  const group = (label: string, cols: number) => (
    <tr>
      <th colSpan={cols} scope="colgroup" className={`${ADMIN_TYPE.overline} px-3 pt-5 pb-1 text-left text-surface-ink/60`}>
        {label}
      </th>
    </tr>
  );

  // Volume: settled shows / played sessions, planned counts, or the difference.
  const countRow = (label: string, actual: number[], planned: number[] | null, ahead: number[] | null) => {
    const v = (i: number): number | null => {
      if (view === 'budget') return planned![i];
      if (view === 'forecast') return ahead ? (i < done ? actual[i] : ahead[i]) : null;
      if (view === 'variance') return i < soFar ? actual[i] - planned![i] : null;
      return i >= soFar && actual[i] === 0 ? null : actual[i];
    };
    const sum = (xs: number[], n = 12) => xs.slice(0, n).reduce((a, b) => a + b, 0);
    const t =
      view === 'budget'
        ? sum(planned!)
        : view === 'forecast'
          ? MONTHS.reduce((tot, _, i) => tot + (v(i) ?? 0), 0)
          : view === 'variance'
            ? sum(actual, soFar) - sum(planned!, soFar)
            : sum(actual, soFar);
    const show = (n: number | null) => (n === null ? '' : view === 'variance' && n > 0 ? `+${n}` : n);
    return (
      <tr className="border-surface-ink/20 border-b text-surface-ink/70">
        <th scope="row" className="px-3 py-2 text-left font-normal whitespace-nowrap">
          {label}
        </th>
        {MONTHS.map((_, i) => (
          <td key={i} className={`${num} ${months[i].month === thisMonth ? shade : ''}`}>
            {show(v(i))}
          </td>
        ))}
        <td className={`${num} font-bold`}>{show(t)}</td>
      </tr>
    );
  };

  // The so-far summary, one row per line (as on the sheet's Summary tab).
  const summaryRow = (r: RowDef) => {
    const b = r.pick(budgetSoFar!);
    const a = r.pick(actualSoFar);
    return (
      <tr key={r.key} className={`border-surface-ink/20 border-b ${r.strong ? 'font-bold' : ''} ${r.key === 'net' ? 'border-t-2 border-t-surface-ink' : ''}`}>
        <th scope="row" className={`px-3 py-2 text-left whitespace-nowrap ${r.strong ? 'font-bold' : 'font-normal'}`}>
          {r.label}
        </th>
        <td className={num}>{money(r.pick(budgetYear!), false)}</td>
        <td className={num}>{money(b, false)}</td>
        <td className={num}>{money(a, r.key === 'net')}</td>
        <td className={`${num} font-bold`}>{money(better(r, b, a), true)}</td>
        <td className={num}>{r.key === 'net' ? '' : money(r.pick(budgetYear!) - a, false)}</td>
        <td className={num}>{forecastYear ? money(r.pick(forecastYear), r.key === 'net') : ''}</td>
        <td className={`${num} font-bold`}>{forecastYear ? money(better(r, r.pick(budgetYear!), r.pick(forecastYear)), true) : ''}</td>
      </tr>
    );
  };

  const yearNav = (
    <div className="flex flex-wrap items-center gap-4 text-body-3">
      <nav aria-label="Year" className="flex gap-4">
        {[year - 1, year + 1].map((y) => (
          <Link key={y} href={`?year=${y}`} className={ADMIN_TYPE.link}>
            {y < year ? `← ${y}` : `${y} →`}
          </Link>
        ))}
      </nav>
      <Link href={`/admin/budget/plan?year=${year}`} className={buttonClassName(plan ? 'secondary' : 'primary', 's')}>
        {!plan ? `Make a ${year} plan` : lockedAt ? 'Edit forecast' : 'Edit plan'}
      </Link>
    </div>
  );

  const card = (label: string, cents: number, meta?: ReactNode) => (
    <div key={label} className="border border-surface-ink px-4 py-3">
      <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>{label}</p>
      <p className={`text-header-3 font-bold tabular-nums ${cents < 0 ? 'text-accent-red' : ''}`}>{dollars(cents)}</p>
      {meta && <p className={ADMIN_TYPE.meta}>{meta}</p>}
    </div>
  );

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Money"
        title={`Budget ${year}`}
        description={
          <>
            The operating plan against what shows, rehearsals, producing, design, Songhaus and private events actually brought in and cost. Shows come from their{' '}
            <Link href="/admin/settlements" className={ADMIN_TYPE.link}>
              settlements
            </Link>{' '}
            in the month of the show; rehearsals are played sessions at their{' '}
            <Link href="/admin/income" className={ADMIN_TYPE.link}>
              Rehearsal Income
            </Link>{' '}
            value; producing and design are the payments on{' '}
            <Link href="/admin/producing" className={ADMIN_TYPE.link}>
              Producing
            </Link>{' '}
            and{' '}
            <Link href="/admin/design" className={ADMIN_TYPE.link}>
              Design
            </Link>{' '}
            in the month they came in; Songhaus is the donations on{' '}
            <Link href="/admin/songhaus" className={ADMIN_TYPE.link}>
              Songhaus
            </Link>
            ; private events are what&apos;s entered on{' '}
            <Link href="/admin/private-events" className={ADMIN_TYPE.link}>
              Private events
            </Link>
            . Gear and other expenses aren&apos;t here.
          </>
        }
        actions={yearNav}
      />

      {plan && (
        <p className="text-body-3">
          {lockedAt ? (
            <>
              <StatusMark tone="ok">Budget locked {lockedLabel}</StatusMark>{' '}
              <span className={ADMIN_TYPE.muted}>Actuals are measured against the locked numbers. Edits to the plan change the forecast only.</span>
            </>
          ) : (
            <>
              <StatusMark tone="attention">Budget not locked</StatusMark>{' '}
              <span className={ADMIN_TYPE.muted}>
                Comparing against the live plan, so editing it moves the target.{' '}
                <Link href={`/admin/budget/plan?year=${year}`} className={ADMIN_TYPE.link}>
                  Lock it
                </Link>{' '}
                when the year starts.
              </span>
            </>
          )}
        </p>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        {budgetYear && soFar === 0
          ? [
              card(`Planned income for ${year}`, totalIncome(budgetYear)),
              card('Planned operating costs', totalExpenses(budgetYear)),
              card('Planned net', net(budgetYear)),
            ]
          : budgetSoFar && budgetYear
            ? [
                card(`Net so far (${soFarLabel})`, net(actualSoFar), `Plan for the same months: ${dollars(net(budgetSoFar))}`),
                card('Better / (worse) than plan', net(actualSoFar) - net(budgetSoFar), 'Net, so far'),
                forecastYear
                  ? card(`Forecast net for ${year}`, net(forecastYear), `Budget: ${dollars(net(budgetYear))}`)
                  : card(`Planned net for ${year}`, net(budgetYear), `${dollars(totalIncome(budgetYear))} in, ${dollars(totalExpenses(budgetYear))} out`),
              ]
            : [
                card('Income so far', totalIncome(actualSoFar)),
                card('Operating costs so far', totalExpenses(actualSoFar)),
                card('Net so far', net(actualSoFar)),
              ]}
      </section>

      {(unsettled.length > 0 || owedCents > 0) && (
        <section className="space-y-2 text-body-3">
          {unsettled.length > 0 && (
            <div className="space-y-1">
              <p>
                <StatusMark tone="attention">
                  {unsettled.length} played show{unsettled.length === 1 ? '' : 's'} not settled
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
          {owedCents > 0 && (
            <p>
              <StatusMark tone="attention">{dollars(owedCents)} rehearsal still owed</StatusMark>{' '}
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

      {budgetSoFar && budgetYear && soFar > 0 && (
        <section className="space-y-3">
          <h2 className={ADMIN_TYPE.heading}>So far ({soFarLabel})</h2>
          <div className="overflow-x-auto border border-surface-ink">
            <table className="text-body-3 w-full min-w-[60rem] border-collapse">
              <thead>
                <tr className="border-b-2 border-surface-ink">
                  {[
                    'Line',
                    `${year} budget`,
                    'Budget so far',
                    'Actual so far',
                    'Better / (worse)',
                    'Left in budget',
                    'Year forecast',
                    'Forecast vs budget',
                  ].map((h, i) => (
                    <th key={h} className={`${ADMIN_TYPE.overline} px-3 py-2 ${i === 0 ? 'text-left' : 'text-right'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {group('Income', 8)}
                {incomeRows.map(summaryRow)}
                {group('Operating costs', 8)}
                {costRows.map(summaryRow)}
                <tr>
                  <td colSpan={8} className="h-3" />
                </tr>
                {summaryRow(netRow)}
              </tbody>
            </table>
          </div>
          <p className={ADMIN_TYPE.meta}>
            Left in budget: for income, what still has to come in; for costs, what&apos;s left to spend. Forecast: {forecastLabel.toLowerCase()}.
          </p>
        </section>
      )}

      {perShowPlan && soFar > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={ADMIN_TYPE.heading}>Per-show check</h2>
            <p className={ADMIN_TYPE.meta}>
              {settledShows} settled show{settledShows === 1 ? '' : 's'} so far · budget planned {plannedShowsSoFar}
            </p>
          </div>
          <p className="text-body-3 text-surface-ink/70">
            Whether the shows themselves did what the budget assumed, whatever their number. More shows than planned raises income and costs on the lines above;
            this shows if each one paid off.
          </p>
          {perShowActual ? (
            <div className="overflow-x-auto border border-surface-ink">
              <table className="text-body-3 w-full min-w-[36rem] border-collapse">
                <thead>
                  <tr className="border-b-2 border-surface-ink">
                    {['Per show', 'Budget', 'Actual average', 'Better / (worse)'].map((h, i) => (
                      <th key={h} className={`${ADMIN_TYPE.overline} px-3 py-2 ${i === 0 ? 'text-left' : 'text-right'}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PER_SHOW_ROWS.map((r) => {
                    const b = perShowPlan[r.key];
                    const a = perShowActual[r.key];
                    const isNet = r.key === 'net';
                    return (
                      <tr key={r.key} className={`border-surface-ink/20 border-b ${isNet ? 'border-t-2 border-t-surface-ink font-bold' : ''}`}>
                        <th scope="row" className={`px-3 py-2 text-left whitespace-nowrap ${isNet ? 'font-bold' : 'font-normal'}`}>
                          {r.label}
                        </th>
                        <td className={num}>{money(b, isNet)}</td>
                        <td className={num}>{money(a, isNet)}</td>
                        <td className={`${num} font-bold`}>{money(r.more === 'better' ? a - b : b - a, true)}</td>
                      </tr>
                    );
                  })}
                  {budgetPlan && playedSessions > 0 && (
                    <tr className="border-surface-ink/20 border-b">
                      <th scope="row" className="px-3 py-2 text-left font-normal whitespace-nowrap">
                        Rehearsal, per session
                      </th>
                      <td className={num}>{money(budgetPlan.sessionCents, false)}</td>
                      <td className={num}>{money(Math.round(rehearsalSoFar / playedSessions), false)}</td>
                      <td className={`${num} font-bold`}>{money(Math.round(rehearsalSoFar / playedSessions) - budgetPlan.sessionCents, true)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-body-3 text-surface-ink/60">No settled shows yet this year.</p>
          )}
          <p className={ADMIN_TYPE.meta}>Averages use settled shows only, so a show still waiting on its door doesn&apos;t drag them down.</p>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className={ADMIN_TYPE.heading}>By month</h2>
          {budget ? (
            <nav aria-label="Show" className="flex gap-4 text-body-3">
              {VIEWS.map((v) =>
                v.key === view ? (
                  <span key={v.key} className="font-bold">
                    {v.label}
                  </span>
                ) : (
                  <Link key={v.key} href={`?year=${year}${v.key === 'actual' ? '' : `&view=${v.key}`}`} scroll={false} className={ADMIN_TYPE.link}>
                    {v.label}
                  </Link>
                ),
              )}
            </nav>
          ) : (
            <p className={ADMIN_TYPE.meta}>Actuals only: no plan for {year} yet.</p>
          )}
        </div>
        {view === 'forecast' && <p className={ADMIN_TYPE.meta}>{forecastLabel}.</p>}
        <div className="overflow-x-auto border border-surface-ink">
          <table className="text-body-3 w-full min-w-[64rem] border-collapse">
            <thead>
              <tr className="border-b-2 border-surface-ink">
                <th className={`${ADMIN_TYPE.overline} px-3 py-2 text-left`}>Line</th>
                {months.map((m, i) => (
                  <th
                    key={m.month}
                    className={`${ADMIN_TYPE.overline} px-3 py-2 text-right ${m.month === thisMonth ? shade : ''} ${
                      view === 'budget' ? '' : view === 'forecast' ? (i >= done ? 'text-surface-ink/60 italic' : '') : i >= soFar ? 'text-surface-ink/40' : ''
                    }`}
                  >
                    {MONTHS[i]}
                  </th>
                ))}
                <th className={`${ADMIN_TYPE.overline} px-3 py-2 text-right`}>{view === 'budget' || view === 'forecast' ? 'Year' : 'So far'}</th>
              </tr>
            </thead>
            <tbody>
              {group('Income', 14)}
              {incomeRows.map(monthRow)}
              {group('Operating costs', 14)}
              {costRows.map(monthRow)}
              <tr>
                <td colSpan={14} className="h-3" />
              </tr>
              {monthRow(netRow)}
              {group('Volume', 14)}
              {countRow(
                view === 'budget' ? 'Shows planned' : view === 'forecast' ? 'Shows' : 'Shows settled',
                months.map((m) => m.shows),
                budgetPlan?.showsByMonth ?? null,
                forecastCounts?.showsByMonth ?? null,
              )}
              {countRow(
                view === 'budget' ? 'Rehearsal sessions planned' : 'Rehearsal sessions',
                months.map((m) => m.sessions),
                budgetPlan?.sessionsByMonth ?? null,
                forecastCounts?.sessionsByMonth ?? null,
              )}
            </tbody>
          </table>
        </div>
      </section>

      {plan?.notes && (
        <section className="space-y-1">
          <h2 className={ADMIN_TYPE.overline}>Plan notes</h2>
          <p className="text-body-3 whitespace-pre-line">{plan.notes}</p>
        </section>
      )}
    </main>
  );
}
