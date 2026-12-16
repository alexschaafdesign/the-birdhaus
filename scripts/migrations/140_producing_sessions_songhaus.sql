-- Money: billable producing sessions, Songhaus income, and a Songhaus budget
-- line. Additive only: two new tables and one defaulted column on budgets.
-- Nothing on shows, bands, settlements or submissions changes.
--
-- producing_work: time worked on a producing project and what it's billed at
-- ("4 hours on Dec 3, $200"). A session is outstanding until a payment covers
-- it; "Mark paid" records one producing_payments row for the selected
-- sessions' total and points them at it. Removing that payment sets them back
-- to outstanding. (Calendar blocks in the 'producing' category are scheduling
-- only and stay as they are.)
create table if not exists producing_work (
  id bigint generated always as identity primary key,
  -- restrict: billed history doesn't vanish with a project.
  project_id bigint not null references producing_projects (id) on delete restrict,
  worked_on date not null,
  hours numeric(5, 2) not null check (hours > 0 and hours <= 100),
  amount_cents int not null check (amount_cents between 0 and 100000000),
  note text not null default '' check (char_length(note) <= 500),
  payment_id bigint references producing_payments (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists producing_work_project_idx on producing_work (project_id);
create index if not exists producing_work_payment_idx on producing_work (payment_id) where payment_id is not null;

-- songhaus_income: donations from a Songhaus event (a Song-a-day edition),
-- one row per event, e.g. "SAD-006", $120. The label is free text: Songhaus
-- mints SAD numbers, this table only records the money.
create table if not exists songhaus_income (
  id bigint generated always as identity primary key,
  received_on date not null,
  label text not null check (char_length(label) between 1 and 100),
  amount_cents int not null check (amount_cents between 1 and 100000000),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists songhaus_income_received_idx on songhaus_income (received_on);

-- Budget: planned Songhaus income per month (cents), January..December.
alter table budgets
  add column if not exists songhaus_by_month int[] not null default array_fill(0, array[12])
  check (cardinality(songhaus_by_month) = 12 and 0 <= all (songhaus_by_month));
