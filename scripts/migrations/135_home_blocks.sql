-- What the home page features beyond its default layout: the hero (the big
-- block, normally the next show) and pinned cards under it. A row existing
-- means it's on; delete it to turn it off. No start/end dates by choice: a
-- block takes itself off the page once it has nothing left to show (a series
-- with no upcoming public night, a show that's past), and the hero falls back
-- to the next show. lib/home.ts resolves them.
--
-- kinds: 'series' (series_id), 'show' (show_id), 'recently_announced'
-- (shows.announced_at, 134; pinned only). Deleting the series or show
-- deletes its block. Additive: a new table only.

create table if not exists home_blocks (
  id bigserial primary key,
  slot text not null check (slot in ('hero', 'pinned')),
  kind text not null check (kind in ('series', 'show', 'recently_announced')),
  series_id bigint references series(id) on delete cascade,
  show_id bigint references shows(id) on delete cascade,
  -- Optional heading over the block, e.g. "THIS WINTER"; null = the default.
  label text,
  -- Pinned order, ascending. Unused for the hero.
  position integer not null default 0,
  created_at timestamptz not null default now(),
  constraint home_blocks_series_ref check ((kind = 'series') = (series_id is not null)),
  constraint home_blocks_show_ref check ((kind = 'show') = (show_id is not null)),
  constraint home_blocks_hero_kind check (slot = 'pinned' or kind in ('series', 'show'))
);

-- One hero at a time.
create unique index if not exists home_blocks_one_hero_idx on home_blocks (slot) where slot = 'hero';
