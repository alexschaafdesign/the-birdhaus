-- Design: Alex's design work for clients, tracked exactly like Producing
-- (projects, logged sessions, payments, Calendar sessions, a Budget line).
-- It shares Producing's tables: producing_projects.stream says which one a
-- project belongs to, and its payments and sessions follow the project.
--
-- Additive: one defaulted column on producing_projects, one on budgets, and a
-- wider check on rehearsal_blackouts.category. Every existing row stays
-- Producing. Nothing on shows, bands, settlements or submissions changes.
alter table producing_projects
  add column if not exists stream text not null default 'producing'
  check (stream in ('producing', 'design'));

-- Blocks: 'design' joins 'producing' as a kind of session.
alter table rehearsal_blackouts drop constraint if exists rehearsal_blackouts_category_check;
alter table rehearsal_blackouts
  add constraint rehearsal_blackouts_category_check check (category in ('block', 'producing', 'design'));

-- Budget: planned design income per month (cents), January..December.
alter table budgets
  add column if not exists design_by_month int[] not null default array_fill(0, array[12])
  check (cardinality(design_by_month) = 12 and 0 <= all (design_by_month));
