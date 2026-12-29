import Link from 'next/link';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { shortDay } from '@/lib/rehearsal/format';
import { activeProjects, listProjects, listStreamSessions, paymentsByMonth } from '@/lib/producing/data';
import { STREAM_INFO, kindsLabel, money, owedCents, projectLabel, type Stream } from '@/lib/producing/shared';
import Schedule from '@/components/admin/producing/Schedule';
import ProjectForm from '@/components/admin/producing/ProjectForm';
import { ADMIN_TABLE, ADMIN_TYPE, PageHeader, StatusMark } from '@/components/admin/ui';

// Studio → Producing and Studio → Design: work for other people, one page each.
// Admin-only. A project holds the agreed fee and the payments received;
// sessions are blocks on the master Calendar, scheduled here or there. Payments feed the
// Budget's line for that work in the month they came in.

function hours(minutes: number) {
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} hr`;
}

export default async function ProjectsView({ stream }: { stream: Stream }) {
  const info = STREAM_INFO[stream];
  const now = new Date();
  const today = chicagoDate(now);
  const year = Number(today.slice(0, 4));
  const [projects, byMonth, sessions, active] = await Promise.all([
    listProjects(stream),
    paymentsByMonth(stream, year),
    listStreamSessions(stream),
    activeProjects(),
  ]);
  const received = byMonth.reduce((a, b) => a + b, 0);
  const owed = projects.filter((p) => p.status === 'active').reduce((t, p) => t + (owedCents(p) ?? 0), 0);
  const openSessions = projects.reduce((t, p) => t + p.openWork, 0);
  const next = projects.filter((p) => p.nextSession).sort((a, b) => a.nextSession!.getTime() - b.nextSession!.getTime())[0];

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Studio"
        title={info.label}
        description={
          <>
            {info.about} Only you see this. Log hours and what&apos;s owed on each project. Booked time also shows on the{' '}
            <Link href="/admin/calendar" className={ADMIN_TYPE.link}>
              Calendar
            </Link>
            . Payments count toward the{' '}
            <Link href={`/admin/budget?year=${year}`} className={ADMIN_TYPE.link}>
              Budget
            </Link>{' '}
            in the month they come in.
          </>
        }
      />

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Received in {year}</p>
          <p className="text-header-3 font-bold tabular-nums">{money(received)}</p>
        </div>
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Still owed on active projects</p>
          <p className={`text-header-3 font-bold tabular-nums ${owed > 0 ? 'text-accent-red' : ''}`}>{money(owed)}</p>
          <p className={ADMIN_TYPE.meta}>
            Fees and sessions less payments{openSessions ? ` · ${openSessions} session${openSessions === 1 ? '' : 's'} unpaid` : ''}
          </p>
        </div>
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Next session</p>
          {next ? (
            <>
              <p className="text-header-4 font-bold">{shortDay(next.nextSession!)}</p>
              <p className={ADMIN_TYPE.meta}>{projectLabel(next)}</p>
            </>
          ) : (
            <p className="text-header-4 text-surface-ink/60">None booked</p>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>Projects</h2>
        {projects.length === 0 ? (
          <p className="text-body-3 text-surface-ink/60">No projects yet. Start one below.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={`${ADMIN_TABLE.table} min-w-[44rem]`}>
              <thead className={ADMIN_TABLE.head}>
                <tr>
                  <th className={ADMIN_TABLE.th}>Project</th>
                  {info.hasKinds && <th className={ADMIN_TABLE.th}>Work</th>}
                  <th className={ADMIN_TABLE.th}>Sessions</th>
                  <th className={`${ADMIN_TABLE.th} ${ADMIN_TABLE.num}`}>Billed</th>
                  <th className={`${ADMIN_TABLE.th} ${ADMIN_TABLE.num}`}>Paid</th>
                  <th className={`${ADMIN_TABLE.th} ${ADMIN_TABLE.num}`}>Owed</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => {
                  const o = owedCents(p);
                  return (
                    <tr key={p.id} className={`${ADMIN_TABLE.row} ${p.status === 'done' ? 'text-surface-ink/60' : ''}`}>
                      <td className={ADMIN_TABLE.td}>
                        <Link href={`${info.href}/${p.id}`} className={`${ADMIN_TYPE.link} font-bold`}>
                          {projectLabel(p)}
                        </Link>
                        {p.status === 'done' && (
                          <>
                            {' '}
                            <StatusMark tone="neutral">done</StatusMark>
                          </>
                        )}
                      </td>
                      {info.hasKinds && <td className={ADMIN_TABLE.td}>{kindsLabel(p.kinds)}</td>}
                      <td className={ADMIN_TABLE.td}>
                        {p.workHours ? (
                          `${hours(p.workHours * 60)} logged`
                        ) : p.sessions ? (
                          `${p.sessions} booked · ${hours(p.sessionMinutes)}`
                        ) : (
                          <span className="text-surface-ink/40">—</span>
                        )}
                        {p.openWork > 0 && (
                          <span className={`${ADMIN_TYPE.meta} text-accent-red block`}>
                            {p.openWork} session{p.openWork === 1 ? '' : 's'} unpaid
                          </span>
                        )}
                        {p.nextSession && <span className={`${ADMIN_TYPE.meta} block`}>Next {shortDay(p.nextSession)}</span>}
                      </td>
                      <td className={`${ADMIN_TABLE.td} ${ADMIN_TABLE.num}`}>
                        {p.feeCents === null && !p.billedCents ? 'Open' : money((p.feeCents ?? 0) + p.billedCents)}
                      </td>
                      <td className={`${ADMIN_TABLE.td} ${ADMIN_TABLE.num}`}>
                        {p.paidCents ? money(p.paidCents) : <span className="text-surface-ink/40">—</span>}
                      </td>
                      <td className={`${ADMIN_TABLE.td} ${ADMIN_TABLE.num} ${o && p.status === 'active' ? 'text-accent-red font-bold' : ''}`}>
                        {o ? money(o) : <span className="text-surface-ink/40">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>Schedule</h2>
        <Schedule stream={stream} sessions={sessions} projects={active} now={now} />
      </section>

      <section className="space-y-3 border border-surface-ink p-4">
        <h2 className={ADMIN_TYPE.heading}>New project</h2>
        <ProjectForm stream={stream} />
      </section>
    </main>
  );
}
