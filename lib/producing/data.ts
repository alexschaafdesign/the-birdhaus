import { randomBytes } from 'node:crypto';
import { sql } from '../db';
import { SITE_URL } from '../site';
import type { Stream, Kind, PayWorkInput, Payment, PaymentInput, Project, ProjectInput, ProjectStatus, ProjectSummary, Session, Work, WorkInput } from './shared';

// Producing and Design queries (migrations 138, 140, 142). They share these
// tables; producing_projects.stream tells them apart. Calendar sessions are
// blocks whose category is the stream (rehearsal_blackouts); they're written through
// lib/rehearsal/blackouts.ts, and only read here. Logged sessions (producing_work) are the
// billing side: hours worked, what's owed, and the payment that covered it.

interface ProjectRow {
  id: number;
  stream: Stream;
  artist: string;
  title: string;
  kinds: Kind[];
  fee_cents: number | null;
  status: ProjectStatus;
  notes: string;
  created_at: Date;
}

const PROJECT_COLUMNS = sql`
  p.id::int as id, p.stream, p.artist, p.title, p.kinds, p.fee_cents, p.status, p.notes, p.created_at
`;

function project(r: ProjectRow): Project {
  return {
    id: r.id,
    stream: r.stream,
    artist: r.artist,
    title: r.title,
    kinds: r.kinds,
    feeCents: r.fee_cents,
    status: r.status,
    notes: r.notes,
    createdAt: r.created_at,
  };
}

// Every project in a stream with its money and session totals: active first, then the
// most recently touched.
export async function listProjects(stream: Stream): Promise<ProjectSummary[]> {
  const rows = await sql<
    (ProjectRow & {
      paid_cents: string;
      billed_cents: string;
      work_hours: number;
      open_work: number;
      open_cents: string;
      payments: number;
      sessions: number;
      session_minutes: number;
      last_session: Date | null;
      next_session: Date | null;
    })[]
  >`
    select ${PROJECT_COLUMNS},
      coalesce(pay.cents, 0)::bigint as paid_cents,
      coalesce(pay.n, 0)::int as payments,
      coalesce(w.billed, 0)::bigint as billed_cents,
      coalesce(w.hours, 0)::float8 as work_hours,
      coalesce(w.open_n, 0)::int as open_work,
      coalesce(w.open_cents, 0)::bigint as open_cents,
      coalesce(s.n, 0)::int as sessions,
      coalesce(s.minutes, 0)::int as session_minutes,
      s.last_session, s.next_session
    from producing_projects p
    left join (
      select project_id, sum(amount_cents) as cents, count(*) as n
      from producing_payments group by project_id
    ) pay on pay.project_id = p.id
    left join (
      select project_id, sum(amount_cents) as billed, sum(hours) as hours,
        count(*) filter (where payment_id is null and amount_cents > 0) as open_n,
        sum(amount_cents) filter (where payment_id is null) as open_cents
      from producing_work group by project_id
    ) w on w.project_id = p.id
    left join (
      select producing_project_id,
        count(*) as n,
        sum(extract(epoch from ends_at - starts_at) / 60) as minutes,
        max(starts_at) filter (where starts_at <= now()) as last_session,
        min(starts_at) filter (where starts_at > now()) as next_session
      from rehearsal_blackouts
      where category = ${stream} and producing_project_id is not null
      group by producing_project_id
    ) s on s.producing_project_id = p.id
    where p.stream = ${stream}
    order by (p.status = 'active') desc, greatest(p.updated_at, s.last_session, s.next_session) desc nulls last, p.id desc
  `;
  return rows.map((r) => ({
    ...project(r),
    paidCents: Number(r.paid_cents),
    billedCents: Number(r.billed_cents),
    workHours: r.work_hours,
    openWork: r.open_work,
    openCents: Number(r.open_cents),
    payments: r.payments,
    sessions: r.sessions,
    sessionMinutes: r.session_minutes,
    lastSession: r.last_session,
    nextSession: r.next_session,
  }));
}

export async function getProject(id: number): Promise<Project | null> {
  const [row] = await sql<ProjectRow[]>`select ${PROJECT_COLUMNS} from producing_projects p where p.id = ${id}`;
  return row ? project(row) : null;
}

// Client links (migration 153): /producing/<token>, no login; possession of the
// link is the access. Producing only. One per project.
export function shareUrl(token: string): string {
  return `${SITE_URL}/producing/${token}`;
}

export async function getShareToken(id: number): Promise<string | null> {
  const [row] = await sql<{ token: string | null }[]>`select share_token as token from producing_projects where id = ${id}`;
  return row?.token ?? null;
}

// The project a live link belongs to, or null (unknown, replaced or turned off).
export async function getProjectByToken(token: string): Promise<Project | null> {
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return null;
  const [row] = await sql<ProjectRow[]>`
    select ${PROJECT_COLUMNS} from producing_projects p where p.share_token = ${token} and p.stream = 'producing'
  `;
  return row ? project(row) : null;
}

// Makes the project's link, replacing any old one. Null when there's no such project.
export async function replaceShareLink(id: number): Promise<string | null> {
  const token = randomBytes(32).toString('base64url');
  const rows = await sql`
    update producing_projects set share_token = ${token} where id = ${id} and stream = 'producing' returning id
  `;
  return rows.length ? token : null;
}

export async function revokeShareLink(id: number): Promise<void> {
  await sql`update producing_projects set share_token = null where id = ${id}`;
}

// Active projects, both streams, for the Calendar's "which project?" picker.
export async function activeProjects(): Promise<{ id: number; stream: Stream; artist: string; title: string }[]> {
  return sql<{ id: number; stream: Stream; artist: string; title: string }[]>`
    select id::int as id, stream, artist, title from producing_projects
    where status = 'active' order by artist, title
  `;
}

export async function createProject(stream: Stream, v: ProjectInput): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    insert into producing_projects (stream, artist, title, kinds, fee_cents, status, notes)
    values (${stream}, ${v.artist}, ${v.title}, ${v.kinds}::text[], ${v.feeCents}, ${v.status}, ${v.notes})
    returning id::int as id
  `;
  return row.id;
}

export async function updateProject(id: number, v: ProjectInput): Promise<boolean> {
  const rows = await sql`
    update producing_projects
    set artist = ${v.artist}, title = ${v.title}, kinds = ${v.kinds}::text[], fee_cents = ${v.feeCents},
        status = ${v.status}, notes = ${v.notes}, updated_at = now()
    where id = ${id}
    returning id
  `;
  return rows.length > 0;
}

// Only a project with no payments or logged sessions can go (money history
// stays). Its Calendar sessions stay on the Calendar as sessions without a project.
export async function deleteProject(id: number): Promise<'deleted' | 'has-payments' | 'missing'> {
  const [{ n }] = await sql<{ n: number }[]>`
    select ((select count(*) from producing_payments where project_id = ${id})
          + (select count(*) from producing_work where project_id = ${id}))::int as n
  `;
  if (n > 0) return 'has-payments';
  const rows = await sql`delete from producing_projects where id = ${id} returning id`;
  return rows.length ? 'deleted' : 'missing';
}

export async function listPayments(projectId: number): Promise<Payment[]> {
  return sql<Payment[]>`
    select pp.id::int as id, pp.project_id::int as "projectId", pp.received_on::text as "receivedOn",
           pp.amount_cents as "amountCents", pp.method, pp.note,
           (select count(*)::int from producing_work w where w.payment_id = pp.id) as sessions
    from producing_payments pp where pp.project_id = ${projectId}
    order by pp.received_on desc, pp.id desc
  `;
}

export async function addPayment(v: PaymentInput): Promise<void> {
  await sql`
    insert into producing_payments (project_id, received_on, amount_cents, method, note)
    values (${v.projectId}, ${v.receivedOn}, ${v.amountCents}, ${v.method}, ${v.note})
  `;
  await sql`update producing_projects set updated_at = now() where id = ${v.projectId}`;
}

// Fix a payment's date, amount, method or note. One that covers logged sessions
// keeps its amount: it's those sessions' total.
export async function updatePayment(id: number, v: Omit<PaymentInput, 'projectId'>): Promise<'saved' | 'amount-locked' | 'missing'> {
  return sql.begin(async (tx) => {
    const [row] = await tx<{ project_id: number; amount_cents: number }[]>`
      select project_id::int as project_id, amount_cents from producing_payments where id = ${id} for update
    `;
    if (!row) return 'missing' as const;
    if (row.amount_cents !== v.amountCents) {
      const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from producing_work where payment_id = ${id}`;
      if (n > 0) return 'amount-locked' as const;
    }
    await tx`
      update producing_payments
      set received_on = ${v.receivedOn}, amount_cents = ${v.amountCents}, method = ${v.method}, note = ${v.note}
      where id = ${id}
    `;
    await tx`update producing_projects set updated_at = now() where id = ${row.project_id}`;
    return 'saved' as const;
  });
}

export async function deletePayment(id: number): Promise<boolean> {
  const rows = await sql`delete from producing_payments where id = ${id} returning id`;
  return rows.length > 0;
}

export async function listWork(projectId: number): Promise<Work[]> {
  return sql<Work[]>`
    select w.id::int as id, w.project_id::int as "projectId", w.worked_on::text as "workedOn",
           w.hours::float8 as hours, w.amount_cents as "amountCents", w.note,
           w.payment_id::int as "paymentId", pp.received_on::text as "paidOn"
    from producing_work w
    left join producing_payments pp on pp.id = w.payment_id
    where w.project_id = ${projectId}
    order by w.worked_on desc, w.id desc
  `;
}

export async function addWork(v: WorkInput): Promise<void> {
  await sql`
    insert into producing_work (project_id, worked_on, hours, amount_cents, note)
    values (${v.projectId}, ${v.workedOn}, ${v.hours}, ${v.amountCents}, ${v.note})
  `;
  await sql`update producing_projects set updated_at = now() where id = ${v.projectId}`;
}

// Fix a logged session's day, hours, amount or note. A paid one keeps its
// amount: it's part of its payment's total.
export async function updateWork(id: number, v: Omit<WorkInput, 'projectId'>): Promise<'saved' | 'amount-locked' | 'missing'> {
  return sql.begin(async (tx) => {
    const [row] = await tx<{ project_id: number; amount_cents: number; payment_id: number | null }[]>`
      select project_id::int as project_id, amount_cents, payment_id::int as payment_id from producing_work where id = ${id} for update
    `;
    if (!row) return 'missing' as const;
    if (row.payment_id !== null && row.amount_cents !== v.amountCents) return 'amount-locked' as const;
    await tx`
      update producing_work
      set worked_on = ${v.workedOn}, hours = ${v.hours}, amount_cents = ${v.amountCents}, note = ${v.note}
      where id = ${id}
    `;
    await tx`update producing_projects set updated_at = now() where id = ${row.project_id}`;
    return 'saved' as const;
  });
}

// A paid session stays (its payment would no longer add up); remove the
// payment first, which sets it back to outstanding.
export async function deleteWork(id: number): Promise<'deleted' | 'paid' | 'missing'> {
  const [row] = await sql<{ payment_id: number | null }[]>`select payment_id::int as payment_id from producing_work where id = ${id}`;
  if (!row) return 'missing';
  if (row.payment_id !== null) return 'paid';
  await sql`delete from producing_work where id = ${id} and payment_id is null`;
  return 'deleted';
}

// "Mark paid": one payment for the chosen outstanding sessions' total, and
// each session pointed at it. All or nothing; refuses if any session isn't
// this project's or is already paid.
export async function payWork(projectId: number, v: PayWorkInput): Promise<{ ok: true; amountCents: number } | { ok: false; error: string }> {
  return sql.begin(async (tx) => {
    const rows = await tx<{ id: number; amount_cents: number }[]>`
      select id::int as id, amount_cents from producing_work
      where project_id = ${projectId} and payment_id is null and id = any(${v.workIds}::bigint[])
      for update
    `;
    if (rows.length !== v.workIds.length) return { ok: false as const, error: 'Some of those sessions are already paid. Reload and try again.' };
    const total = rows.reduce((t, r) => t + r.amount_cents, 0);
    if (total < 1) return { ok: false as const, error: 'Those sessions add up to $0, so there’s nothing to record.' };
    const [pay] = await tx<{ id: number }[]>`
      insert into producing_payments (project_id, received_on, amount_cents, method, note)
      values (${projectId}, ${v.receivedOn}, ${total}, ${v.method}, ${v.note})
      returning id::int as id
    `;
    await tx`update producing_work set payment_id = ${pay.id} where id = any(${v.workIds}::bigint[])`;
    await tx`update producing_projects set updated_at = now() where id = ${projectId}`;
    return { ok: true as const, amountCents: total };
  });
}

export async function listSessions(projectId: number): Promise<Session[]> {
  return sql<Session[]>`
    select id::int as id, starts_at as start, ends_at as "end", note
    from rehearsal_blackouts
    where producing_project_id = ${projectId}
    order by starts_at desc
  `;
}

// Every Calendar session in a stream, on a project or not, newest first.
export async function listStreamSessions(stream: Stream): Promise<(Session & { projectId: number | null; projectLabel: string | null })[]> {
  return sql<(Session & { projectId: number | null; projectLabel: string | null })[]>`
    select b.id::int as id, b.starts_at as start, b.ends_at as "end", b.note, p.id::int as "projectId",
           case when p.id is null then null when p.title = '' then p.artist else p.artist || ' · ' || p.title end as "projectLabel"
    from rehearsal_blackouts b
    left join producing_projects p on p.id = b.producing_project_id
    where b.category = ${stream}
    order by b.starts_at desc
  `;
}

// A stream's income: cents received in each month of `year` (by the payment's
// date), January..December.
export async function paymentsByMonth(stream: Stream, year: number): Promise<number[]> {
  const rows = await sql<{ m: number; cents: string }[]>`
    select extract(month from pp.received_on)::int as m, sum(pp.amount_cents)::bigint as cents
    from producing_payments pp
    join producing_projects p on p.id = pp.project_id
    where p.stream = ${stream} and pp.received_on >= ${`${year}-01-01`} and pp.received_on <= ${`${year}-12-31`}
    group by 1
  `;
  const out = Array(12).fill(0) as number[];
  for (const r of rows) out[r.m - 1] = Number(r.cents);
  return out;
}
