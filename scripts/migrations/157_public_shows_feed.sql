-- Calendar feed of confirmed public shows only (lib/public-shows-feed.ts).
-- Its own secret token, separate from the master calendar's: same model as
-- booking_calendar_feeds (105), one live token, reset = revoke and mint.
-- Additive; a new table only.

create table if not exists public_shows_calendar_feeds (
  id bigint generated always as identity primary key,
  token text not null unique check (char_length(token) >= 32),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create unique index if not exists public_shows_calendar_feeds_one_live
  on public_shows_calendar_feeds ((true)) where revoked_at is null;
