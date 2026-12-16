-- Series: a named run of shows (Winter Shindig, later Fresh Cuts). A series
-- only groups shows: each night stays its own show with its own lineup,
-- tickets, RSVPs and settlement. Additive: a new table plus two nullable
-- columns on shows, so live code keeps working before the deploy lands.
create table if not exists series (
  id bigserial primary key,
  slug text not null unique,
  name text not null,
  tagline text,
  description_markdown text not null default '',
  flyer text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists series_name_lower_idx on series (lower(name));

-- Deleting a series leaves its shows in place, just ungrouped.
alter table shows
  add column if not exists series_id bigint references series(id) on delete set null;

-- "Night 2" of the series. Optional; null sorts the night by date only.
alter table shows
  add column if not exists series_number integer check (series_number > 0);

create index if not exists shows_series_id_idx on shows (series_id) where series_id is not null;
