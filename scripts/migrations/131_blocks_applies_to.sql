-- Blocks can close a date for shows only: Alex out of town, rehearsals still
-- run. 'all' (every existing block) closes the time for rehearsals and, all
-- day, for shows; 'shows' only marks the date Blocked for shows. Additive,
-- defaulted, so live code keeps working before the deploy lands.
alter table rehearsal_blackouts
  add column if not exists applies_to text not null default 'all'
  check (applies_to in ('all', 'shows'));
