-- "I've sent it" on Venmo (lib/rehearsal/venmo-claims.ts). Additive. Set while
-- Alex hasn't answered yet; cleared once he says Got it or Not there.
-- Sessions covered by one Venmo payment share a key.
alter table rehearsal_bookings add column if not exists venmo_key text;
alter table rehearsal_bookings add column if not exists venmo_cents int check (venmo_cents > 0);
alter table rehearsal_bookings add column if not exists venmo_said_at timestamptz;
alter table rehearsal_bookings add column if not exists venmo_nudged_at timestamptz;
create index if not exists rehearsal_bookings_venmo_idx on rehearsal_bookings (venmo_key) where venmo_key is not null;
