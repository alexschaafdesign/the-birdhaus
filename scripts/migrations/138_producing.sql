-- Producing: Alex's recording / producing / mixing work for other artists.
-- Admin-only (no band link, nothing public). Additive: two new tables, two
-- nullable-or-defaulted columns on rehearsal_blackouts (the Calendar's blocks)
-- and one defaulted column on budgets. Nothing on shows, bands, settlements or
-- submissions changes.
--
-- A project is one job for an artist; payments are money received against it
-- (deposit, final, whatever), counted in the month received. Sessions aren't a
-- table of their own: they're Calendar blocks with category 'producing', so
-- they close time like any block and show on the master Calendar.

create table if not exists producing_projects (
  id bigint generated always as identity primary key,
  artist text not null check (char_length(artist) between 1 and 200),
  title text not null default '' check (char_length(title) <= 200),
  kinds text[] not null default '{}'
    check (kinds <@ array['recording', 'producing', 'mixing', 'mastering']::text[]),
  -- The agreed total, if there is one. Null = open / by the hour.
  fee_cents int check (fee_cents is null or fee_cents between 0 and 100000000),
  status text not null default 'active' check (status in ('active', 'done')),
  notes text not null default '' check (char_length(notes) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists producing_payments (
  id bigint generated always as identity primary key,
  -- restrict: money history doesn't vanish with a project.
  project_id bigint not null references producing_projects (id) on delete restrict,
  received_on date not null,
  amount_cents int not null check (amount_cents between 1 and 100000000),
  method text not null default '' check (method in ('', 'venmo', 'cash', 'check', 'square', 'other')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists producing_payments_project_idx on producing_payments (project_id);
create index if not exists producing_payments_received_idx on producing_payments (received_on);

-- Blocks: a producing session is a block in the 'producing' category, optionally
-- on a project. Existing blocks stay 'block'.
alter table rehearsal_blackouts
  add column if not exists category text not null default 'block'
  check (category in ('block', 'producing'));
alter table rehearsal_blackouts
  add column if not exists producing_project_id bigint references producing_projects (id) on delete set null;
create index if not exists rehearsal_blackouts_producing_idx
  on rehearsal_blackouts (producing_project_id) where producing_project_id is not null;

-- Budget: planned producing income per month (cents), January..December.
alter table budgets
  add column if not exists producing_by_month int[] not null default array_fill(0, array[12])
  check (cardinality(producing_by_month) = 12 and 0 <= all (producing_by_month));
