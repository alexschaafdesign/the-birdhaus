import Link from 'next/link';
import type { ReactNode } from 'react';
import { getRehearsalSettings } from '@/lib/rehearsal/settings';
import { incomeSessions } from '@/lib/rehearsal/income-data';
import {
  CELLS,
  CELL_LABELS,
  inCell,
  incomeByBand,
  incomeByMonth,
  monthRange,
  rateCardCents,
  sessionCents,
  sessionKind,
  tally,
  type Cell,
  type IncomeSession,
  type Tally,
} from '@/lib/rehearsal/income';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { lengthLabel } from '@/lib/rehearsal/estimate';
import { money, sessionLabel } from '@/lib/rehearsal/format';
import PaymentButtons from '@/components/rehearsal/PaymentButtons';
import { ADMIN_TYPE, PageHeader, StatusMark } from '@/components/admin/ui';

// Money → Rehearsals (/admin/income) and Rehearsals → Money
// (/admin/rehearsal/money), one view in both sections. Links here stay relative
// (?…) so the panel opens in the section you're in.
//
// It shows what rehearsals should bring in, month by month and band by band
// (lib/rehearsal/income.ts). Each session is worth the rate card's price for
// its length (or the band's special rate); comped sessions and comped bands
// count $0. Internal only: payments stay off, bands see none of this. Shows'
// money stays on Settlements.
//
// Every cell links to a side panel (?month=YYYY-MM|all&cell=…&band=id) listing
// the sessions behind its number, grouped by band, with Paid / Comp buttons.

const BACK = 3;
const AHEAD = 6;

function monthName(month: string, opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) {
  return new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

const num = 'text-right tabular-nums';
const head = `${ADMIN_TYPE.overline} px-3 py-2 text-right text-surface-ink/60`;
const dash = <span className="text-surface-ink/40">—</span>;

// What a tally shows in each column.
function cellValue(t: Tally, cell: Cell): { text: ReactNode; empty: boolean; alert?: boolean } {
  switch (cell) {
    case 'sessions':
      return { text: t.sessions, empty: !t.sessions };
    case 'expected':
      return { text: money(t.expectedCents), empty: !t.expectedCents };
    case 'received':
      return { text: money(t.receivedCents), empty: !t.receivedCents };
    case 'owed':
      return { text: money(t.owedCents), empty: !t.owedCents, alert: t.owedCents > 0 };
    case 'upcoming':
      return { text: money(t.upcomingCents), empty: !t.upcomingCents };
    case 'comped':
      return { text: t.compedSessions, empty: !t.compedSessions };
    case 'free':
      return { text: t.freeSessions, empty: !t.freeSessions };
    case 'requests':
      return { text: `${t.pendingSessions} · ${money(t.pendingCents)}`, empty: !t.pendingSessions };
  }
}

export type IncomeSearchParams = Promise<{ month?: string; cell?: string; band?: string }>;

export default async function IncomeView({
  overline,
  title,
  searchParams,
}: {
  overline: string;
  title: string;
  searchParams: IncomeSearchParams;
}) {
  const now = new Date();
  const thisMonth = chicagoDate(now).slice(0, 7);
  const months = monthRange(thisMonth, BACK, AHEAD);
  const sp = await searchParams;
  const panelMonth = sp.month === 'all' || (sp.month && months.includes(sp.month)) ? sp.month : null;
  const panelCell = CELLS.includes(sp.cell as Cell) ? (sp.cell as Cell) : null;
  const panelBand = sp.band && /^\d+$/.test(sp.band) ? Number(sp.band) : null;

  const [settings, sessions] = await Promise.all([
    getRehearsalSettings(),
    incomeSessions(months[0], months[months.length - 1]),
  ]);
  const rows = incomeByMonth(sessions, months, settings, now);
  const all = tally(sessions, settings, now);
  const bands = incomeByBand(sessions, settings, now);
  const ahead = rows.filter((r) => r.month > thisMonth).reduce((t, r) => t + r.expectedCents, 0);
  const rangeLabel = `${monthName(months[0], { month: 'short', year: 'numeric' })} – ${monthName(months[months.length - 1], { month: 'short', year: 'numeric' })}`;

  const href = (month: string, cell: Cell, band?: number | null) =>
    `?${new URLSearchParams({ month, cell, ...(band ? { band: String(band) } : {}) }).toString()}`;

  // One clickable table cell.
  function TCell({ t, cell, month, band, strong }: { t: Tally; cell: Cell; month: string; band?: number; strong?: boolean }) {
    const v = cellValue(t, cell);
    const open = panelCell === cell && panelMonth === month && (panelBand ?? undefined) === band;
    return (
      <td className={`p-0 ${open ? 'bg-surface-ink text-surface-paper' : ''}`}>
        {v.empty ? (
          <span className={`block px-3 py-2 ${num}`}>{dash}</span>
        ) : (
          <Link
            href={href(month, cell, band)}
            scroll={false}
            className={`block px-3 py-2 ${num} hover:bg-surface-ink/10 ${ADMIN_TYPE.focus} ${strong ? 'font-bold' : ''} ${v.alert && !open ? 'text-accent-red font-bold' : ''}`}
          >
            {v.text}
          </Link>
        )}
      </td>
    );
  }

  // The panel.
  const panelSessions =
    panelMonth && panelCell
      ? sessions.filter(
          (s) =>
            (panelMonth === 'all' || s.month === panelMonth) &&
            (panelBand === null || s.bandId === panelBand) &&
            inCell(s, panelCell, now),
        )
      : [];
  const groups = new Map<number, IncomeSession[]>();
  for (const s of panelSessions) groups.set(s.bandId, [...(groups.get(s.bandId) ?? []), s]);
  const panelBandName = panelBand !== null ? sessions.find((s) => s.bandId === panelBand)?.bandName : null;
  const panelTotal = panelSessions.reduce((t, s) => t + sessionCents(s, settings), 0);
  const countCell = panelCell === 'sessions' || panelCell === 'comped' || panelCell === 'free';

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline={overline}
        title={title}
        description={
          <>
            Each session is worth the{' '}
            <Link href="/admin/rehearsal/settings" className={ADMIN_TYPE.link}>
              rate card
            </Link>{' '}
            price for its length, repeating or not, unless the band has a special rate. Comped sessions, comped bands and free sessions (every 4th) count $0. Click any
            number to see the sessions behind it. Only you see this.
          </>
        }
      />

      <section className="grid gap-4 sm:grid-cols-3">
        {(
          [
            [`Expected in ${monthName(thisMonth, { month: 'long' })}`, rows.find((r) => r.month === thisMonth)!.expectedCents, href(thisMonth, 'expected')],
            [`Booked for the next ${AHEAD} months`, ahead, null],
            ['Still owed (played, not marked paid)', all.owedCents, href('all', 'owed')],
          ] as const
        ).map(([label, cents, link]) => {
          const body = (
            <>
              <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>{label}</p>
              <p className="text-header-3 font-bold tabular-nums">{money(cents)}</p>
            </>
          );
          return link && cents ? (
            <Link key={label} href={link} scroll={false} className={`block border border-surface-ink px-4 py-3 hover:bg-surface-ink/10 ${ADMIN_TYPE.focus}`}>
              {body}
            </Link>
          ) : (
            <div key={label} className="border border-surface-ink px-4 py-3">
              {body}
            </div>
          );
        })}
      </section>

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>By month</h2>
        <div className="overflow-x-auto border border-surface-ink">
          <table className="text-body-3 w-full min-w-[46rem] border-collapse">
            <thead>
              <tr className="border-b border-surface-ink">
                <th className={`${head} text-left`}>Month</th>
                {CELLS.map((c) => (
                  <th key={c} className={head}>
                    {CELL_LABELS[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month} className={`border-b border-surface-ink/20 ${r.month < thisMonth ? 'text-surface-ink/70' : ''}`}>
                  <td className="px-3 py-2 text-left">
                    <span className={r.month === thisMonth ? 'font-bold' : ''}>{monthName(r.month)}</span>
                    {r.month === thisMonth && <span className="text-data-caption-13 text-surface-ink/60"> · now</span>}
                  </td>
                  {CELLS.map((c) => (
                    <TCell key={c} t={r} cell={c} month={r.month} strong={c === 'expected'} />
                  ))}
                </tr>
              ))}
              <tr className="border-t-2 border-surface-ink font-bold">
                <td className="px-3 py-2 text-left">All {months.length} months</td>
                {CELLS.map((c) => (
                  <TCell key={c} t={all} cell={c} month="all" strong />
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={ADMIN_TYPE.heading}>By band</h2>
          <p className={ADMIN_TYPE.meta}>{rangeLabel}</p>
        </div>
        {bands.length === 0 ? (
          <p className="text-body-3 text-surface-ink/60">No sessions in these months.</p>
        ) : (
          <div className="overflow-x-auto border border-surface-ink">
            <table className="text-body-3 w-full min-w-[46rem] border-collapse">
              <thead>
                <tr className="border-b border-surface-ink">
                  <th className={`${head} text-left`}>Band</th>
                  <th className={`${head} text-left`}>Pays</th>
                  {CELLS.map((c) => (
                    <th key={c} className={head}>
                      {CELL_LABELS[c]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bands.map((b) => {
                  const notes = sessions.find((s) => s.bandId === b.bandId)?.rateNotes ?? '';
                  return (
                    <tr key={b.bandId} className="border-b border-surface-ink/20">
                      <td className="px-3 py-2 text-left">
                        <Link href={`/admin/rehearsal/bands/${b.bandId}`} className={`${ADMIN_TYPE.link} font-bold`}>
                          {b.bandName}
                        </Link>
                      </td>
                      <td className="max-w-48 px-3 py-2 text-left">
                        {b.bandComped ? (
                          <StatusMark tone="neutral">comped band</StatusMark>
                        ) : b.bandRateCents !== null ? (
                          <span className="text-surface-ink/70">Special rate: {money(b.bandRateCents)} a session</span>
                        ) : (
                          <span className="text-surface-ink/70">Rate card</span>
                        )}
                        {notes && (
                          <span className="text-data-caption-13 block truncate text-surface-ink/60" title={notes}>
                            {notes}
                          </span>
                        )}
                      </td>
                      {CELLS.map((c) => (
                        <TCell key={c} t={b} cell={c} month="all" band={b.bandId} strong={c === 'expected'} />
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {panelMonth && panelCell && (
        <div>
          <Link href="?" scroll={false} aria-label="Close" className="bg-surface-ink/60 fixed inset-0 z-40" />
          <aside
            role="dialog"
            aria-label={`${CELL_LABELS[panelCell]} details`}
            className="fixed inset-y-0 right-0 z-50 w-full max-w-lg space-y-5 overflow-y-auto border-l-2 border-surface-ink bg-surface-paper p-5 text-body-3"
          >
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>
                  {[panelBandName, panelMonth === 'all' ? rangeLabel : monthName(panelMonth)].filter(Boolean).join(' · ')}
                </p>
                <h3 className={ADMIN_TYPE.heading}>
                  {CELL_LABELS[panelCell]}:{' '}
                  {countCell
                    ? `${panelSessions.length} session${panelSessions.length === 1 ? '' : 's'}`
                    : money(panelTotal)}
                </h3>
              </div>
              <Link href="?" scroll={false} className={ADMIN_TYPE.link}>
                Close
              </Link>
            </div>

            <nav aria-label="Switch column" className="text-data-caption-13 flex flex-wrap gap-x-3 gap-y-1">
              {CELLS.map((c) =>
                c === panelCell ? (
                  <span key={c} className="font-bold">
                    {CELL_LABELS[c]}
                  </span>
                ) : (
                  <Link key={c} href={href(panelMonth, c, panelBand)} scroll={false} className={ADMIN_TYPE.link}>
                    {CELL_LABELS[c]}
                  </Link>
                ),
              )}
            </nav>

            {panelSessions.length === 0 ? (
              <p className="text-surface-ink/60">Nothing here.</p>
            ) : (
              [...groups.values()].map((list) => {
                const first = list[0];
                const subtotal = list.reduce((t, s) => t + sessionCents(s, settings), 0);
                return (
                  <section key={first.bandId} className="space-y-2 border-t border-surface-ink pt-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link href={`/admin/rehearsal/bands/${first.bandId}`} className={`${ADMIN_TYPE.link} font-bold`}>
                        {first.bandName}
                      </Link>
                      <span className="tabular-nums">
                        {list.length} session{list.length === 1 ? '' : 's'}
                        {subtotal ? ` · ${money(subtotal)}` : ''}
                      </span>
                    </div>
                    {(first.bandComped || first.rateNotes) && (
                      <p className="text-data-caption-13 text-surface-ink/70">
                        {first.bandComped && <StatusMark tone="neutral">comped band</StatusMark>} {first.rateNotes}
                      </p>
                    )}
                    <ul className="space-y-2">
                      {list.map((s) => {
                        const kind = sessionKind(s);
                        return (
                          <li key={s.id} className="space-y-1">
                            <div className="flex flex-wrap items-baseline gap-x-3">
                              <span className="font-bold">{sessionLabel(s.startsAt, s.endsAt)}</span>
                              <span className="text-surface-ink/60">{lengthLabel(s.startsAt, s.endsAt)}</span>
                              <span className="ml-auto tabular-nums">
                                {kind === 'charged' ? (
                                  money(rateCardCents(s, settings))
                                ) : (
                                  <span className="text-surface-ink/60">
                                    <s>{money(rateCardCents(s, settings))}</s>{' '}
                                    {kind === 'refunded' ? 'refunded' : kind === 'free' ? (s.paymentStatus === 'free' ? 'free' : 'free once the 3 before it are paid') : s.bandComped ? 'band comped' : 'comped'}
                                  </span>
                                )}
                              </span>
                            </div>
                            {s.status === 'pending' ? (
                              <StatusMark tone="attention">request, not confirmed</StatusMark>
                            ) : (
                              <PaymentButtons id={s.id} status={s.paymentStatus} method={s.paymentMethod} provider={s.paymentProvider} />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
