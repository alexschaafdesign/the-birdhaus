import Link from 'next/link';
import { notFound } from 'next/navigation';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { activeProjects, getProject, getShareToken, listPayments, listSessions, listWork, shareUrl } from '@/lib/producing/data';
import { STREAM_INFO, kindsLabel, money, owedCents, projectLabel, type Stream } from '@/lib/producing/shared';
import ProjectForm from '@/components/admin/producing/ProjectForm';
import ClientLink from '@/components/admin/producing/ClientLink';
import Payments from '@/components/admin/producing/Payments';
import Schedule from '@/components/admin/producing/Schedule';
import WorkLog from '@/components/admin/producing/WorkLog';
import { ADMIN_TYPE, PageHeader } from '@/components/admin/ui';

// Studio → Producing / Design → one project: money (billed, paid, owed), logged
// sessions (hours + what's owed, marked paid), payments, its schedule (the
// booked time the Calendar shows), and details.

export default async function ProjectView({ stream, id }: { stream: Stream; id: string }) {
  const info = STREAM_INFO[stream];
  const project = /^\d+$/.test(id) ? await getProject(Number(id)) : null;
  if (!project || project.stream !== stream) notFound();
  const now = new Date();
  const [payments, sessions, work, shareToken, active] = await Promise.all([
    listPayments(project.id),
    listSessions(project.id),
    listWork(project.id),
    getShareToken(project.id),
    activeProjects(),
  ]);
  // A finished project isn't in the active list, but its own page still offers it.
  const projects = active.some((p) => p.id === project.id) ? active : [project, ...active];
  const paidCents = payments.reduce((t, p) => t + p.amountCents, 0);
  const billedCents = work.reduce((t, w) => t + w.amountCents, 0);
  const owed = owedCents({ feeCents: project.feeCents, paidCents, billedCents });
  const billedParts = [
    project.feeCents !== null ? `${money(project.feeCents)} fee` : null,
    work.length ? `${work.length} session${work.length === 1 ? '' : 's'}` : null,
  ];
  const minutes = (list: typeof sessions) => list.reduce((t, s) => t + (s.end.getTime() - s.start.getTime()) / 60_000, 0);
  const hrs = (m: number) => `${Number.isInteger(m / 60) ? m / 60 : (m / 60).toFixed(1)} hr`;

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
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={ADMIN_TYPE.heading}>Schedule</h2>
          {sessions.length > 0 && <p className={ADMIN_TYPE.meta}>{`${sessions.length} booked · ${hrs(minutes(sessions))} in all`}</p>}
        </div>
        <Schedule
          stream={stream}
          projectId={project.id}
          sessions={sessions.map((s) => ({ ...s, projectId: project.id, projectLabel: projectLabel(project) }))}
          projects={projects}
          now={now}
        />
      </section>

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>Logged sessions</h2>
        <p className={ADMIN_TYPE.meta}>Hours worked and what&apos;s owed for them.</p>
        <WorkLog stream={stream} projectId={project.id} work={work} today={chicagoDate(now)} />
      </section>

      <section className="space-y-3">
        <h2 className={ADMIN_TYPE.heading}>Payments</h2>
        <Payments projectId={project.id} payments={payments} today={chicagoDate(now)} />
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
