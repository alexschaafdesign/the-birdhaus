-- Rehearsal holds: a rehearsal Alex pencils in on the Rehearsal calendar for a
-- band typed in by name, without adding the band to the rehearsal system (no
-- rehearsal_bands row, no email, no payment). Like a block, it closes that
-- time to bands booking; unlike a block it shows as a rehearsal and never
-- marks a day Blocked for shows. New table, additive.
create table if not exists rehearsal_holds (
  id bigint generated always as identity primary key,
  band_name text not null check (char_length(band_name) between 1 and 200),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 2000),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Two holds never overlap (overlap with bookings is checked under the
  -- bookings lock, lib/rehearsal/holds.ts).
  constraint rehearsal_holds_no_overlap exclude using gist (tstzrange(starts_at, ends_at) with &&)
);
create index if not exists rehearsal_holds_ends_at_idx on rehearsal_holds (ends_at);
