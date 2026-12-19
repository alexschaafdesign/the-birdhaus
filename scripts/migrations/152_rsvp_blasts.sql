-- One row per RSVP blast sent from a show's RSVPs tab (Email all RSVPs / Email
-- non-buyers), so the composer can show when each audience was last emailed
-- and nobody gets the same nudge twice by accident. Additive only: a new table;
-- nothing on shows, bands, settlements or submissions changes.
create table if not exists rsvp_blasts (
  id bigint generated always as identity primary key,
  show_id bigint not null references shows(id) on delete cascade,
  audience text not null check (audience in ('all', 'not-bought')),
  subject text not null,
  sent_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists rsvp_blasts_show_idx on rsvp_blasts (show_id, created_at desc);
