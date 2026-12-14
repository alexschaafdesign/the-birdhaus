-- Money: income from private events (a party, a rental, a shoot), one row per
-- event, and a Private events budget line. Additive only: one new table and
-- one defaulted column on budgets. Nothing on shows, bands, settlements or
-- submissions changes.
create table if not exists private_events (
  id bigint generated always as identity primary key,
  event_on date not null,
  name text not null check (char_length(name) between 1 and 100),
  amount_cents int not null check (amount_cents between 1 and 100000000),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists private_events_event_idx on private_events (event_on);

-- Budget: planned private event income per month (cents), January..December.
alter table budgets
  add column if not exists private_events_by_month int[] not null default array_fill(0, array[12])
  check (cardinality(private_events_by_month) = 12 and 0 <= all (private_events_by_month));
