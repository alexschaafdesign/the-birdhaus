import Link from 'next/link';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { sessionFields, sessionWhen } from '@/lib/producing/session-times';
import { STREAM_INFO, type Session, type Stream } from '@/lib/producing/shared';
import { AddSession, SessionActions, type ProjectOption } from '@/components/admin/producing/SessionForms';
import { ADMIN_TYPE } from '@/components/admin/ui';

// Booked time for one project (projectId given) or a whole stream: coming up,
// past, and "Add a session". Each can be edited or removed, past ones too.
// These are the same sessions the master Calendar shows.

type Row = Session & { projectId: number | null; projectLabel: string | null };

const PAST_SHOWN = 5;

export default function Schedule({
  stream,
  projectId,
  sessions,
  projects,
  now,
}: {
  stream: Stream;
  projectId?: number;
  sessions: Row[]; // newest first
  projects: ProjectOption[];
  now: Date;
}) {
  const upcoming = sessions.filter((s) => s.end > now).reverse();
  const past = sessions.filter((s) => s.end <= now);

  const list = (rows: Row[]) => (
    <ul className="text-body-3 divide-surface-ink/20 border-surface-ink/20 divide-y border-y">
      {rows.map((s) => {
        const day = chicagoDate(s.start);
        const when = sessionWhen(s.start, s.end, now);
        return (
          <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
            <span>
              <Link href={`/admin/calendar?month=${day.slice(0, 7)}&day=${day}`} className={ADMIN_TYPE.link}>
                {when}
              </Link>
              {!projectId &&
                (s.projectId ? (
                  <>
                    {' · '}
                    <Link href={`${STREAM_INFO[stream].href}/${s.projectId}`} className={`${ADMIN_TYPE.link} font-bold`}>
                      {s.projectLabel}
                    </Link>
                  </>
                ) : (
                  <span className="text-surface-ink/60"> · no project</span>
                ))}
              {s.note && <span className="text-surface-ink/60"> · {s.note}</span>}
            </span>
            <SessionActions
              session={{ id: s.id, stream, when, fields: sessionFields(s.start, s.end), note: s.note, projectId: s.projectId, projectLabel: s.projectLabel }}
              projects={projects}
            />
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className={ADMIN_TYPE.overline}>Coming up</h3>
        {upcoming.length ? list(upcoming) : <p className="text-body-3 text-surface-ink/60">Nothing booked.</p>}
      </div>
      <AddSession stream={stream} projects={projects} projectId={projectId} today={chicagoDate(now)} />
      {past.length > 0 && (
        <div className="space-y-1">
          <h3 className={ADMIN_TYPE.overline}>Past</h3>
          {list(past.slice(0, PAST_SHOWN))}
          {past.length > PAST_SHOWN && (
            <details className="space-y-1">
              <summary className={`text-data-caption-13 cursor-pointer py-1 ${ADMIN_TYPE.link}`}>{past.length - PAST_SHOWN} earlier</summary>
              {list(past.slice(PAST_SHOWN))}
            </details>
          )}
        </div>
      )}
    </div>
  );
}
