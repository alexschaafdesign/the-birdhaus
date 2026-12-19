import type { Metadata } from 'next';
import { cache } from 'react';
import { SITE_NAME } from '@/lib/site';
import { SiteFrame } from '@/components/night/SiteFrame';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { timeRange } from '@/lib/rehearsal/format';
import { getProjectByToken, listPayments, listSessions, listWork } from '@/lib/producing/data';
import { METHOD_LABELS, clientSchedule, hoursLabel, kindsLabel, money, owedCents } from '@/lib/producing/shared';

export const dynamic = 'force-dynamic';

// A producing client's private page: their sessions and their invoice, read
// only. The link is the access (no login), so it's kept out of indexes and
// never sent on as a Referer. The project's own notes and payment notes are
// Alex's and stay off this page.

// One lookup per request, shared by the link preview and the page.
const projectFor = cache((token: string) => getProjectByToken(token));

const CONTACT_EMAIL = process.env.ADMIN_NOTIFY_EMAIL || 'alex@thebirdhaus.org';

// No og:url, so the token isn't repeated in the tags; no amounts either.
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const project = await projectFor((await params).token);
  const base: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };
  if (!project) return { ...base, title: 'Producing' };
  const title = `${project.artist} · Sessions & invoice`;
  const description = `${project.artist}'s private page at the BIRDHAUS: session schedule and invoice.`;
  return {
    ...base,
    title,
    description,
    openGraph: { type: 'website', siteName: SITE_NAME, title: `${title} · ${SITE_NAME}`, description },
    twitter: { card: 'summary', title: `${title} · ${SITE_NAME}`, description },
  };
}

// "Wed 18 Nov", with the year when it isn't this one.
function dayLabel(date: string, today: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  }).format(new Date(`${date}T12:00:00Z`));
}

const LIST = 'divide-surface-ink/20 border-surface-ink/20 divide-y border-y';
const ROW = 'text-body-3 flex flex-wrap items-baseline gap-x-6 gap-y-1 py-3';
// Phones: date and amount on one line, the note under them.
const WHEN = 'font-bold sm:min-w-56';
const NOTE = 'order-last w-full sm:order-none sm:w-auto';
const AMOUNT = 'ml-auto font-bold tabular-nums';
// The VHS green, darkened so small text reads on paper.
const PAID = 'text-[color-mix(in_srgb,var(--vhs-green)_75%,black)]';
const SUBHEAD = 'text-data-overline-11 font-bold tracking-[--spacing(0.625)] uppercase';

function EmailAlex() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-accent-red underline underline-offset-4">
      {CONTACT_EMAIL}
    </a>
  );
}

export default async function ProducingClientPage({ params }: { params: Promise<{ token: string }> }) {
  const project = await projectFor((await params).token);

  if (!project) {
    return (
      <SiteFrame stats={null}>
        <section aria-labelledby="inactive" className="text-body-3 flex max-w-xl flex-col gap-3 leading-normal">
          <SectionHeader id="inactive" label="Producing" />
          <p>This link isn&apos;t active any more.</p>
          <p>
            Working on something here? Email <EmailAlex /> for a fresh link.
          </p>
        </section>
      </SiteFrame>
    );
  }

  const now = new Date();
  const today = chicagoDate(now);
  const [payments, sessions, work] = await Promise.all([listPayments(project.id), listSessions(project.id), listWork(project.id)]);
  const { upcoming, past } = clientSchedule(sessions, work, now, chicagoDate);

  const paidCents = payments.reduce((t, p) => t + p.amountCents, 0);
  const billedCents = work.reduce((t, w) => t + w.amountCents, 0);
  const remaining = owedCents({ feeCents: project.feeCents, paidCents, billedCents });
  const totals = [
    { label: 'Total', value: remaining === null ? 'Not set yet' : money((project.feeCents ?? 0) + billedCents) },
    { label: 'Paid so far', value: money(paidCents) },
    { label: 'Remaining', value: remaining === null ? '—' : money(remaining), due: Boolean(remaining) },
  ];
  const about = [project.title, kindsLabel(project.kinds)].filter(Boolean).join(' · ');

  return (
    <SiteFrame stats={null}>
      <div className="flex w-full max-w-5xl flex-col gap-10">
        <section aria-labelledby="hello" className="flex flex-col gap-3">
          <p className="text-data-overline-11 text-accent-red font-bold tracking-[--spacing(0.625)] uppercase">Producing · your project page</p>
          <h1 id="hello" className="text-display-2 leading-[0.95] font-bold break-words">
            {project.artist}
          </h1>
          <span aria-hidden className="bg-surface-ink block h-1.5 w-full" />
          {about && <p className="text-body-2">{about}</p>}
        </section>

        <section aria-labelledby="schedule" className="flex flex-col gap-6">
          <SectionHeader id="schedule" label="Schedule" />
          <div className="flex flex-col gap-3">
            <h3 className={SUBHEAD}>Coming up</h3>
            {upcoming.length === 0 ? (
              <p className="text-body-3">Nothing on the calendar yet.</p>
            ) : (
              <ul className={LIST}>
                {upcoming.map((s) => (
                  <li key={s.id} className={ROW}>
                    <span className={WHEN}>
                      {dayLabel(chicagoDate(s.start), today)} · {timeRange(s.start, s.end)}
                    </span>
                    {s.note && <span className={NOTE}>{s.note}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {past.length > 0 && (
            <div className="flex flex-col gap-3">
              <h3 className={SUBHEAD}>Past sessions ({past.length})</h3>
              <ul className={LIST}>
                {past.map((p) => (
                  <li key={p.key} className={ROW}>
                    <span className={WHEN}>
                      {dayLabel(p.day, today)} · {p.session ? timeRange(p.session.start, p.session.end) : hoursLabel(p.hours)}
                    </span>
                    {p.note && <span className={NOTE}>{p.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section aria-labelledby="invoice" className="flex flex-col gap-6">
          <SectionHeader id="invoice" label="Invoice" />
          <dl className="border-surface-ink divide-surface-ink grid divide-y-2 border-2 sm:grid-cols-3 sm:divide-x-2 sm:divide-y-0">
            {totals.map((t) => (
              <div key={t.label} className="flex flex-col gap-1 px-4 py-3">
                <dt className={SUBHEAD}>{t.label}</dt>
                <dd className={`text-header-3 font-bold tabular-nums ${t.due ? 'text-accent-red' : ''}`}>{t.value}</dd>
              </div>
            ))}
          </dl>

          {(project.feeCents !== null || work.length > 0) && (
            <div className="flex flex-col gap-3">
              <h3 className={SUBHEAD}>What it&apos;s for</h3>
              <ul className={LIST}>
                {project.feeCents !== null && (
                  <li className={ROW}>
                    <span className={WHEN}>Project fee</span>
                    <span className={AMOUNT}>{money(project.feeCents)}</span>
                  </li>
                )}
                {work.map((w) => (
                  <li key={w.id} className={ROW}>
                    <span className={WHEN}>
                      {dayLabel(w.workedOn, today)} · {hoursLabel(w.hours)}
                    </span>
                    {w.note && <span className={NOTE}>{w.note}</span>}
                    <span className={`${AMOUNT} ${w.paymentId !== null ? PAID : ''}`}>
                      {w.paymentId !== null && <span className="text-data-overline-11 mr-3 tracking-[--spacing(0.625)] uppercase">✓ Paid</span>}
                      {w.amountCents === 0 ? 'No charge' : money(w.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {payments.length > 0 && (
            <div className="flex flex-col gap-3">
              <h3 className={SUBHEAD}>Payments</h3>
              <ul className={LIST}>
                {payments.map((p) => (
                  <li key={p.id} className={ROW}>
                    <span className={WHEN}>{dayLabel(p.receivedOn, today)}</span>
                    {p.method && p.method !== 'other' && <span className={NOTE}>{METHOD_LABELS[p.method]}</span>}
                    <span className={AMOUNT}>{money(p.amountCents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <p className="text-body-3">
          Something look off? Email <EmailAlex />.
        </p>
      </div>
    </SiteFrame>
  );
}
