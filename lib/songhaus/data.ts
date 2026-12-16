import { sql } from '../db';
import type { SonghausEntry, SonghausInput } from './shared';

// Songhaus income queries (songhaus_income, migration 140).

const COLUMNS = sql`id::int as id, received_on::text as "receivedOn", label, amount_cents as "amountCents", note`;

export async function listSonghaus(year: number): Promise<SonghausEntry[]> {
  return sql<SonghausEntry[]>`
    select ${COLUMNS} from songhaus_income
    where received_on >= ${`${year}-01-01`} and received_on <= ${`${year}-12-31`}
    order by received_on desc, id desc
  `;
}

// The most recent label of any year, to suggest the next edition.
export async function latestLabel(): Promise<string | undefined> {
  const [row] = await sql<{ label: string }[]>`select label from songhaus_income order by received_on desc, id desc limit 1`;
  return row?.label;
}

export async function addSonghaus(v: SonghausInput): Promise<void> {
  await sql`
    insert into songhaus_income (received_on, label, amount_cents, note)
    values (${v.receivedOn}, ${v.label}, ${v.amountCents}, ${v.note})
  `;
}

export async function updateSonghaus(id: number, v: SonghausInput): Promise<boolean> {
  const rows = await sql`
    update songhaus_income
    set received_on = ${v.receivedOn}, label = ${v.label}, amount_cents = ${v.amountCents}, note = ${v.note}
    where id = ${id}
    returning id
  `;
  return rows.length > 0;
}

export async function deleteSonghaus(id: number): Promise<boolean> {
  const rows = await sql`delete from songhaus_income where id = ${id} returning id`;
  return rows.length > 0;
}

// Songhaus income: cents recorded in each month of `year`, January..December.
export async function songhausByMonth(year: number): Promise<number[]> {
  const rows = await sql<{ m: number; cents: string }[]>`
    select extract(month from received_on)::int as m, sum(amount_cents)::bigint as cents
    from songhaus_income
    where received_on >= ${`${year}-01-01`} and received_on <= ${`${year}-12-31`}
    group by 1
  `;
  const out = Array(12).fill(0) as number[];
  for (const r of rows) out[r.m - 1] = Number(r.cents);
  return out;
}
