import Link from 'next/link';
import { notFound } from 'next/navigation';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { sessionLabel } from '@/lib/rehearsal/format';
import { getProject, getShareToken, listPayments, listSessions, listWork, shareUrl } from '@/lib/producing/data';
import { STREAM_INFO, kindsLabel, money, owedCents, projectLabel, type Stream } from '@/lib/producing/shared';
import ProjectForm from '@/components/admin/producing/ProjectForm';
import ClientLink from '@/components/admin/producing/ClientLink';
import Payments from '@/components/admin/producing/Payments';
import WorkLog from '@/components/admin/producing/WorkLog';
import { ADMIN_TYPE, PageHeader } from '@/components/admin/ui';

// Studio → Producing / Design → one project: money (billed, paid, owed), logged
// sessions (hours + what's owed, marked paid), payments, the Calendar's
// blocks for it (scheduling, added there), and details.

export default async function ProjectView({ stream, id }: { stream: Stream; id: string }) {
  const info = STREAM_INFO[stream];
  const project = /^\d+$/.test(id) ? await getProject(Number(id)) : null;
  if (!project || project.stream !== stream) notFound();
  const now = new Date();
  const [payments, sessions, work, shareToken] = await Promise.all([
    listPayments(project.id),
    listSessions(project.id),
    listWork(project.id),
    getShareToken(project.id),
  ]);
  const paidCents = payments.reduce((t, p) => t + p.amountCents, 0);
  const billedCents = work.reduce((t, w) => t + w.amountCents, 0);
  const owed = owedCents({ feeCents: project.feeCents, paidCents, billedCents });
  const billedParts = [
    project.feeCents !== null ? `${money(project.feeCents)} fee` : null,
    work.length ? `${work.length} session${work.length === 1 ? '' : 's'}` : null,
  ];
  const upcoming = sessions.filter((s) => s.start > now).reverse();
  const past = sessions.filter((s) => s.start <= now);
  const minutes = (list: typeof sessions) => list.reduce((t, s) => t + (s.end.getTime() - s.start.getTime()) / 60_000, 0);
  const hrs = (m: number) => `${Number.isInteger(m / 60) ? m / 60 : (m / 60).toFixed(1)} hr`;

  const sessionItem = (s: (typeof sessions)[number]) => {
    const day = chicagoDate(s.start);
    return (
      <li key={s.id}>
        <Link href={`/admin/calendar?month=${day.slice(0, 7)}&day=${day}`} className={ADMIN_TYPE.link}>
          {sessionLabel(s.start, s.end)}
        </Link>
        {s.note && <span className="text-surface-ink/60"> · {s.note}</span>}
      </li>
    );
  };

  return (
    <main className="mx-auto max-w-4xl space-y-8 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline={
          <Link href={info.href} className={ADMIN_TYPE.link}>
            Studio · {info.label}
          </Link>
        }
        title={projectLabel(project)}
        description={[kindsLabel(project.kinds), project.status === 'done' ? 'Done' : null].filter(Boolean).join(' · ') || undefined}
      />

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Billed</p>
          <p className="text-header-3 font-bold tabular-nums">{owed === null ? 'Open' : money((project.feeCents ?? 0) + billedCents)}</p>
          <p className={ADMIN_TYPE.meta}>{billedParts.filter(Boolean).join(' + ') || 'No fee or sessions yet'}</p>
        </div>
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Paid</p>
          <p className="text-header-3 font-bold tabular-nums">{money(paidCents)}</p>
          <p className={ADMIN_TYPE.meta}>
            {payments.length} payment{payments.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="border border-surface-ink px-4 py-3">
          <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>Still owed</p>
          <p className={`text-header-3 font-bold tabular-nums ${owed ? 'text-accent-red' : ''}`}>{owed === null ? '—' : money(owed)}</p>
          {owed === null && <p className={ADMIN_TYPE.meta}>Nothing billed yet</p>}
        </div>
      </section>

      {stream === 'producing' && (
        <section className="space-y-3">
          <h2 className={ADMIN_TYPE.heading}>Client link</h2>
          <ClientLink projectId={project.id} artist={project.artist} url={shareToken ? shareUrl(shareToken) : null} />
        </section>
      )}

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>Sessions</h2>
        <WorkLog stream={stream} projectId={project.id} work={work} today={chicagoDate(now)} />
      </section>

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>Payments</h2>
        <Payments projectId={project.id} payments={payments} today={chicagoDate(now)} />
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={ADMIN_TYPE.heading}>On the calendar</h2>
          <p className={ADMIN_TYPE.meta}>{sessions.length ? `${sessions.length} · ${hrs(minutes(sessions))} in all` : 'None yet'}</p>
        </div>
        <p className="text-body-3 text-surface-ink/70">
          Booking time? Add it on the{' '}
          <Link href="/admin/calendar" className={ADMIN_TYPE.link}>
            Calendar
          </Link>
          : open a day, choose {info.label} session, and pick this project.
        </p>
        {upcoming.length > 0 && (
          <div className="space-y-1">
            <h3 className={ADMIN_TYPE.overline}>Coming up</h3>
            <ul className="text-body-3 space-y-1">{upcoming.map(sessionItem)}</ul>
          </div>
        )}
        {past.length > 0 && (
          <div className="space-y-1">
            <h3 className={ADMIN_TYPE.overline}>Done</h3>
            <ul className="text-body-3 space-y-1">{past.map(sessionItem)}</ul>
          </div>
        )}
      </section>

      <section className="space-y-3 border border-surface-ink p-4">
        <h2 className={ADMIN_TYPE.heading}>Details</h2>
        <ProjectForm
          stream={stream}
          id={project.id}
          canDelete={payments.length === 0 && work.length === 0}
          initial={{
            artist: project.artist,
            title: project.title,
            kinds: project.kinds,
            feeCents: project.feeCents,
            status: project.status,
            notes: project.notes,
          }}
        />
      </section>
    </main>
  );
}
