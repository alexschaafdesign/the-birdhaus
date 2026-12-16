-- A rotating home page hero: you pick a few shows and/or series, and each
-- visit to the home page shows one of them at random (lib/home.ts, kind
-- 'rotation'). Nothing moves while the page is open; the pick happens per
-- request. The picks hang off the block in home_block_items, each exactly one
-- show or one series with a real foreign key, so deleting a show or series
-- drops it from the rotation and deleting the block drops its list. Picks
-- with nothing upcoming are skipped; with none left the hero falls back to the
-- next show, as other kinds do.
--
-- Additive for live code: a new table, and the two checks on home_blocks
-- widened to allow the new kind. Code from before this ignores a kind it
-- doesn't know and shows the next show.

alter table home_blocks drop constraint if exists home_blocks_kind_check;
alter table home_blocks add constraint home_blocks_kind_check
  check (kind in ('series', 'show', 'recently_announced', 'rotation'));

alter table home_blocks drop constraint if exists home_blocks_hero_kind;
alter table home_blocks add constraint home_blocks_hero_kind
  check (slot = 'pinned' or kind in ('series', 'show', 'rotation'));

create table if not exists home_block_items (
  id bigserial primary key,
  block_id bigint not null references home_blocks(id) on delete cascade,
  show_id bigint references shows(id) on delete cascade,
  series_id bigint references series(id) on delete cascade,
  position integer not null default 0,
  constraint home_block_items_one_ref check ((show_id is null) <> (series_id is null))
);

create unique index if not exists home_block_items_show_idx on home_block_items (block_id, show_id) where show_id is not null;
create unique index if not exists home_block_items_series_idx on home_block_items (block_id, series_id) where series_id is not null;
create index if not exists home_block_items_block_idx on home_block_items (block_id);
