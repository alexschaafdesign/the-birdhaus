-- Money → Budget: one operating plan per year (lib/budget). The plan is
-- driver-based, as on the 2027 budget sheet: per-show and per-session
-- averages times the planned counts for each month. Actuals are never stored
-- here; they're read live from settlements and rehearsal bookings.
-- Additive: a new table nothing else reads.

create table if not exists budgets (
  year int primary key check (year between 2020 and 2100),
  avg_door_cents int not null default 0 check (avg_door_cents >= 0),
  avg_cooler_cents int not null default 0 check (avg_cooler_cents >= 0),
  -- Door deal: the first house_cut to the venue, then artist_split_pct of the rest.
  house_cut_cents int not null default 10000 check (house_cut_cents >= 0),
  artist_split_pct numeric(5,2) not null default 75 check (artist_split_pct between 0 and 100),
  sound_cents int not null default 12500 check (sound_cents >= 0),
  supplies_cents int not null default 0 check (supplies_cents >= 0),
  -- Card/Venmo fees as a share of door + cooler (cash pays none, so this is a
  -- blended rate, not the processor's).
  fee_pct numeric(5,2) not null default 0 check (fee_pct between 0 and 100),
  session_cents int not null default 0 check (session_cents >= 0),
  -- Planned counts, January..December.
  shows_by_month int[] not null default array_fill(0, array[12])
    check (cardinality(shows_by_month) = 12 and 0 <= all (shows_by_month)),
  sessions_by_month int[] not null default array_fill(0, array[12])
    check (cardinality(sessions_by_month) = 12 and 0 <= all (sessions_by_month)),
  notes text not null default '' check (char_length(notes) <= 4000),
  updated_at timestamptz not null default now()
);

-- 2027, from the "Birdhaus 2027 Budget" sheet's Assumptions tab. The fee rate
-- is 2026's actual (fees ÷ door + cooler ≈ 2.2%), not the sheet's 3% of all income.
insert into budgets (year, avg_door_cents, avg_cooler_cents, house_cut_cents, artist_split_pct,
                     sound_cents, supplies_cents, fee_pct, session_cents, shows_by_month, sessions_by_month)
values (2027, 37000, 3300, 10000, 75, 12500, 6200, 2.2, 5000,
        array[8,4,4,4,4,4,4,4,4,4,4,4], array[3,3,3,3,3,3,3,3,3,3,3,3])
on conflict (year) do nothing;
