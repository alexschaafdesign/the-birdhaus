-- Money → Budget: lock a year's budget. Locking copies the plan as it stands
-- into locked_plan (the Plan object from lib/budget/plan.ts, as JSON); the
-- Budget page then compares actuals against that frozen copy, and the live
-- plan carries on as the forecast. Unlocking clears it. Additive, nullable.
alter table budgets add column if not exists locked_plan jsonb;
alter table budgets add column if not exists locked_at timestamptz;
