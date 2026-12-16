-- A band's special rate: a fixed price per session that overrides the rate card
-- on Money → Rehearsal Income (e.g. a band promised $150 for 4 sessions =
-- 3750). Null = the rate card. Internal only. Additive, nullable.
alter table rehearsal_bands add column if not exists special_rate_cents integer
  check (special_rate_cents is null or special_rate_cents >= 0);
