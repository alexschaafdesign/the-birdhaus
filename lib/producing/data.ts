import { sql } from '../db';
import type { Kind, Payment, PaymentInput, Project, ProjectInput, ProjectStatus, ProjectSummary, Session } from './shared';

// Producing queries (migration 138). Sessions are Calendar blocks with
// category 'producing' (rehearsal_blackouts); they're added and removed on the
// master Calendar, and only read here.

interface ProjectRow {
  id: number;
  artist: string;
  title: string;
  kinds: Kind[];
  fee_cents: number | null;
  status: ProjectStatus;
  notes: string;
  created_at: Date;
}

const PROJECT_COLUMNS = sql`
  p.id::int as id, p.artist, p.title, p.kinds, p.fee_cents, p.status, p.notes, p.created_at
`;

function project(r: ProjectRow): Project {
  return {
    id: r.id,
    artist: r.artist,
    title: r.title,
    kinds: r.kinds,
    feeCents: r.fee_cents,
    status: r.status,
    notes: r.notes,
    createdAt: r.created_at,
  };
}

// Every project with its money and session totals: active first, then the
// most recently touched.
export async function listProjects(): Promise<ProjectSummary[]> {
  const rows = await sql<
    (ProjectRow & {
      paid_cents: string;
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
      coalesce(s.n, 0)::int as sessions,
      coalesce(s.minutes, 0)::int as session_minutes,
      s.last_session, s.next_session
    from producing_projects p
    left join (
      select project_id, sum(amount_cents) as cents, count(*) as n
      from producing_payments group by project_id
    ) pay on pay.project_id = p.id
    left join (
      select producing_project_id,
        count(*) as n,
        sum(extract(epoch from ends_at - starts_at) / 60) as minutes,
        max(starts_at) filter (where starts_at <= now()) as last_session,
        min(starts_at) filter (where starts_at > now()) as next_session
      from rehearsal_blackouts
      where category = 'producing' and producing_project_id is not null
      group by producing_project_id
    ) s on s.producing_project_id = p.id
    order by (p.status = 'active') desc, greatest(p.updated_at, s.last_session, s.next_session) desc nulls last, p.id desc
  `;
  return rows.map((r) => ({
    ...project(r),
    paidCents: Number(r.paid_cents),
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

// Active projects for the Calendar's "which project?" picker.
export async function activeProjects(): Promise<{ id: number; artist: string; title: string }[]> {
  return sql<{ id: number; artist: string; title: string }[]>`
    select id::int as id, artist, title from producing_projects
    where status = 'active' order by artist, title
  `;
}

export async function createProject(v: ProjectInput): Promise<number> {
  const [row] = await sql<{ id: number }[]>`
    insert into producing_projects (artist, title, kinds, fee_cents, status, notes)
    values (${v.artist}, ${v.title}, ${v.kinds}::text[], ${v.feeCents}, ${v.status}, ${v.notes})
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

// Only a project with no payments can go (money history stays). Its sessions
// stay on the Calendar as plain producing blocks.
export async function deleteProject(id: number): Promise<'deleted' | 'has-payments' | 'missing'> {
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from producing_payments where project_id = ${id}`;
  if (n > 0) return 'has-payments';
  const rows = await sql`delete from producing_projects where id = ${id} returning id`;
  return rows.length ? 'deleted' : 'missing';
}

export async function listPayments(projectId: number): Promise<Payment[]> {
  return sql<Payment[]>`
    select id::int as id, project_id::int as "projectId", received_on::text as "receivedOn",
           amount_cents as "amountCents", method, note
    from producing_payments where project_id = ${projectId}
    order by received_on desc, id desc
  `;
}

export async function addPayment(v: PaymentInput): Promise<void> {
  await sql`
    insert into producing_payments (project_id, received_on, amount_cents, method, note)
    values (${v.projectId}, ${v.receivedOn}, ${v.amountCents}, ${v.method}, ${v.note})
  `;
  await sql`update producing_projects set updated_at = now() where id = ${v.projectId}`;
}

export async function deletePayment(id: number): Promise<boolean> {
  const rows = await sql`delete from producing_payments where id = ${id} returning id`;
  return rows.length > 0;
}

export async function listSessions(projectId: number): Promise<Session[]> {
  return sql<Session[]>`
    select id::int as id, starts_at as start, ends_at as "end", note
    from rehearsal_blackouts
    where category = 'producing' and producing_project_id = ${projectId}
    order by starts_at desc
  `;
}

// Producing income: cents received in each month of `year` (by the payment's
// date), January..December.
export async function paymentsByMonth(year: number): Promise<number[]> {
  const rows = await sql<{ m: number; cents: string }[]>`
    select extract(month from received_on)::int as m, sum(amount_cents)::bigint as cents
    from producing_payments
    where received_on >= ${`${year}-01-01`} and received_on <= ${`${year}-12-31`}
    group by 1
  `;
  const out = Array(12).fill(0) as number[];
  for (const r of rows) out[r.m - 1] = Number(r.cents);
  return out;
}

