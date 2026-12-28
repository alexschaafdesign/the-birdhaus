'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { STREAM_INFO, projectLabel, type Stream } from '@/lib/producing/shared';
import { sessionBody, type SessionFields } from '@/lib/producing/session-times';
import { TIMES, clock, endClock, endTimesWith, withCurrent } from '@/components/admin/rehearsal/times';
import { ADMIN_TYPE, FIELD_INLINE, buttonClassName } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

// Scheduling a producing or design session: Edit and Remove on one that's
// booked (past or upcoming), and "Add a session". A session is a block on the
// master Calendar; editing changes it in place. Nothing is emailed.

export interface ProjectOption {
  id: number;
  stream: Stream;
  artist: string;
  title: string;
}

export interface EditableSession {
  id: number;
  stream: Stream;
  when: string; // "Wed 18 Nov, 12–6pm"
  fields: SessionFields;
  note: string;
  projectId: number | null;
  projectLabel: string | null;
}

const LINK_RED = 'text-data-caption-13 text-accent-red cursor-pointer underline underline-offset-4 hover:no-underline';

function SessionForm({
  stream,
  session,
  initial,
  projects,
  projectId: projectId0,
  onDone,
}: {
  stream: Stream;
  session?: EditableSession; // editing this one; none = adding
  initial: SessionFields;
  projects: ProjectOption[];
  projectId: number | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [projectId, setProjectId] = useState(projectId0);
  const [note, setNote] = useState(session?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (over: Partial<SessionFields>) => setF((cur) => ({ ...cur, ...over }));

  const options = projects.filter((p) => p.stream === stream).map((p) => ({ id: p.id, label: projectLabel(p) }));
  // A finished project isn't offered, except to a session already on it.
  if (session?.projectId && !options.some((o) => o.id === session.projectId)) {
    options.unshift({ id: session.projectId, label: session.projectLabel ?? 'This project' });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/rehearsal/blackouts${session ? `/${session.id}` : ''}`, {
      method: session ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...sessionBody(f), note, category: stream, projectId }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(d?.error ?? 'Didn’t save. Try again.');
    if (d.conflicts?.length) alert(`Saved. It overlaps confirmed rehearsal(s), flagged but not cancelled: ${d.conflicts.join('; ')}`);
    onDone();
    router.refresh();
  }

  return (
    <form onSubmit={save} className="text-body-3 mt-2 w-full space-y-3 border-2 border-surface-ink p-3">
      <p className="font-bold">{session ? `Edit ${session.when}` : 'Add a session'}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="Day"
          required
          value={f.date}
          onChange={(e) => set({ date: e.target.value, ...(f.through === f.date || f.through < e.target.value ? { through: e.target.value } : {}) })}
          className={FIELD_INLINE}
        />
        {f.allDay ? (
          <>
            <span>through</span>
            <input type="date" aria-label="Through" required min={f.date} value={f.through} onChange={(e) => set({ through: e.target.value })} className={FIELD_INLINE} />
          </>
        ) : (
          <>
            <select aria-label="Start" value={f.from} onChange={(e) => set({ from: e.target.value })} className={FIELD_INLINE}>
              {withCurrent(TIMES, initial.from).map((t) => (
                <option key={t} value={t}>
                  {clock(t)}
                </option>
              ))}
            </select>
            <span>to</span>
            <select aria-label="End" value={f.to} onChange={(e) => set({ to: e.target.value })} className={FIELD_INLINE}>
              {endTimesWith(initial.to).map((t) => (
                <option key={t} value={t}>
                  {endClock(t)}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          className="accent-surface-ink size-4"
          checked={f.allDay}
          onChange={(e) => set({ allDay: e.target.checked, through: f.date })}
        />
        All day
      </label>
      <label className="flex flex-wrap items-center gap-2">
        <span>Project</span>
        <select value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : null)} className={`${FIELD_INLINE} min-w-48`}>
          <option value="">No project</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <input
        aria-label="Note"
        placeholder={`Note (optional), e.g. ${STREAM_INFO[stream].blockNote}`}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className={`${FIELD_INLINE} w-full`}
      />
      {stream === 'producing' && <p className={ADMIN_TYPE.meta}>If the project has a client link, they see the time and the note there.</p>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy} className={buttonClassName('primary', 's')}>
          {busy ? 'Saving…' : session ? 'Save' : 'Add session'}
        </button>
        <button type="button" disabled={busy} onClick={onDone} className={`text-data-caption-13 ${ADMIN_TYPE.link}`}>
          Never mind
        </button>
        {error && (
          <span role="alert" className={FORM.error}>
            {error}
          </span>
        )}
      </div>
    </form>
  );
}

// "Edit" and "Remove" beside a session. Editing opens the form under it, so
// the parent should be a wrapping flex row.
export function SessionActions({ session, projects }: { session: EditableSession; projects: ProjectOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    const several = session.fields.through !== session.fields.date ? ' It covers several days, and all of it goes.' : '';
    if (!confirm(`Remove the ${session.when} session from the schedule?${several}`)) return;
    setBusy(true);
    const res = await fetch(`/api/admin/rehearsal/blackouts/${session.id}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (!res?.ok) alert('Didn’t remove it. Try again.');
    router.refresh();
  }

  if (open) {
    return (
      <SessionForm
        stream={session.stream}
        session={session}
        initial={session.fields}
        projects={projects}
        projectId={session.projectId}
        onDone={() => setOpen(false)}
      />
    );
  }
  return (
    <span className="flex gap-3">
      <button type="button" onClick={() => setOpen(true)} aria-label={`Edit ${session.when}`} className={`text-data-caption-13 ${ADMIN_TYPE.link}`}>
        Edit
      </button>
      <button type="button" disabled={busy} onClick={remove} aria-label={`Remove ${session.when}`} className={LINK_RED}>
        Remove
      </button>
    </span>
  );
}

export function AddSession({
  stream,
  projects,
  projectId = null,
  today,
}: {
  stream: Stream;
  projects: ProjectOption[];
  projectId?: number | null;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClassName('primary', 's')}>
        Add a session
      </button>
    );
  }
  return (
    <SessionForm
      stream={stream}
      initial={{ date: today, through: today, allDay: false, from: '12:00', to: '18:00' }}
      projects={projects}
      projectId={projectId}
      onDone={() => setOpen(false)}
    />
  );
}
