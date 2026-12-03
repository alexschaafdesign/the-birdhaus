-- When a show was announced, for the home page's "Recently announced" (and
-- anything else that wants it). Until now `announced` was a bare boolean, so
-- there's no history to backfill: existing rows stay null ("announced before
-- we kept track") and only announcements from here on get a time.
--
-- Stamped by a trigger rather than in app code, because several writers set
-- `announced` (the show form's create and update routes, imports, postpone).
-- false → true stamps now(); true → false clears it, so un-announcing and
-- re-announcing counts as a fresh announcement. An insert that's already
-- announced is stamped too. An explicit announced_at in the same statement
-- wins, so a script can set a known time.
--
-- Additive: a nullable column with no default (metadata-only, no rewrite) and
-- a trigger that only touches that column, so live code is unaffected.

alter table shows add column if not exists announced_at timestamptz;

create or replace function shows_announced_at_stamp() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.announced and new.announced_at is null then
      new.announced_at := now();
    elsif not new.announced then
      new.announced_at := null;
    end if;
    return new;
  end if;

  -- UPDATE of announced.
  if new.announced and not old.announced then
    if new.announced_at is not distinct from old.announced_at then
      new.announced_at := now();
    end if;
  elsif old.announced and not new.announced then
    new.announced_at := null;
  end if;
  return new;
end
$$;

drop trigger if exists shows_announced_at_stamp on shows;
create trigger shows_announced_at_stamp
  before insert or update of announced on shows
  for each row execute function shows_announced_at_stamp();

create index if not exists shows_announced_at_idx on shows (announced_at desc)
  where announced_at is not null;
