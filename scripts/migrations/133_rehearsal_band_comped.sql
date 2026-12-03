-- A band Alex doesn't charge: every session counts $0 on Money → Income.
-- (One session comped = that booking's payment_status 'comped', as before.)
-- Internal only. Additive, defaulted.
alter table rehearsal_bands add column if not exists comped boolean not null default false;
