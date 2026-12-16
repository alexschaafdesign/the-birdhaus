import { sql } from '../db';
import type { PrivateEvent, PrivateEventInput } from './shared';

// Private event income queries (private_events, migration 148).

const COLUMNS = sql`id::int as id, event_on::text as "eventOn", name, amount_cents as "amountCents", note`;

export async function listPrivateEvents(year: number): Promise<PrivateEvent[]> {
  return sql<PrivateEvent[]>`
    select ${COLUMNS} from private_events
    where event_on >= ${`${year}-01-01`} and event_on <= ${`${year}-12-31`}
    order by event_on desc, id desc
  `;
}

export async function addPrivateEvent(v: PrivateEventInput): Promise<void> {
  await sql`
    insert into private_events (event_on, name, amount_cents, note)
    values (${v.eventOn}, ${v.name}, ${v.amountCents}, ${v.note})
  `;
}

export async function updatePrivateEvent(id: number, v: PrivateEventInput): Promise<boolean> {
  const rows = await sql`
    update private_events
    set event_on = ${v.eventOn}, name = ${v.name}, amount_cents = ${v.amountCents}, note = ${v.note}
    where id = ${id}
    returning id
  `;
  return rows.length > 0;
}

export async function deletePrivateEvent(id: number): Promise<boolean> {
  const rows = await sql`delete from private_events where id = ${id} returning id`;
  return rows.length > 0;
}

// Private event income: cents recorded in each month of `year`, January..December.
export async function privateEventsByMonth(year: number): Promise<number[]> {
  const rows = await sql<{ m: number; cents: string }[]>`
    select extract(month from event_on)::int as m, sum(amount_cents)::bigint as cents
    from private_events
    where event_on >= ${`${year}-01-01`} and event_on <= ${`${year}-12-31`}
    group by 1
  `;
  const out = Array(12).fill(0) as number[];
  for (const r of rows) out[r.m - 1] = Number(r.cents);
  return out;
}
