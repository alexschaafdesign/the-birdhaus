-- A show can be marked Private: one that's never meant for the public site.
-- It's a label on top of being unannounced, so a private show can't also be
-- announced (the check), and every public query that asks for `announced`
-- leaves it out without knowing about this column. The API keeps the two in
-- step: marking private unannounces, announcing clears private.
--
-- Additive, defaults to false: the code live before this deploy keeps working.

alter table shows add column if not exists is_private boolean not null default false;

alter table shows drop constraint if exists shows_private_not_announced;
alter table shows add constraint shows_private_not_announced
  check (not (is_private and announced));
