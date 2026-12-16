-- Tours: someone comes to see the basement before booking. Free, 30 minutes,
-- one-off, no gear or payment, so mostly different wording.
--
-- rehearsal_bookings.kind: 'tour' rows hold their time like any booking but
--   are left out of income, estimates and payment counts.
-- rehearsal_leads.wants_tour: ticked "I'd like to come see the space first."
--
-- Additive with defaults: live code never sets either, so every row it writes
-- stays a rehearsal.
alter table rehearsal_bookings
  add column if not exists kind text not null default 'rehearsal' check (kind in ('rehearsal', 'tour'));
alter table rehearsal_leads
  add column if not exists wants_tour boolean not null default false;
