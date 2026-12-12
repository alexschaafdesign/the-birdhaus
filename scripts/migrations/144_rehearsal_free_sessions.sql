-- Rehearsal: two lengths (1 hour $20, 3 hours $50), and every 3 paid sessions
-- of a length earn a free one of the same length (lib/rehearsal/free-sessions.ts).
--
-- payment_status 'free': an earned free session. Separate from 'comped' (a
-- choice Alex made), and not 'unpaid', so nothing counts it as owed. Only
-- loosens the check; no column changes type.
alter table rehearsal_bookings drop constraint if exists rehearsal_bookings_payment_status_check;
alter table rehearsal_bookings add constraint rehearsal_bookings_payment_status_check
  check (payment_status in ('unpaid', 'paid', 'comped', 'refunded', 'free'));

-- The new menu. Still editable in Rehearsals → Settings. Bookings and series
-- already made keep their lengths.
update rehearsal_settings set
  allowed_lengths = '{60,180}',
  min_minutes = least(min_minutes, 60),
  max_minutes = greatest(max_minutes, 180),
  rate_hourly_cents = 2000,
  rate_packages = '[{"minutes":180,"cents":5000}]',
  updated_at = now();

-- Copy: only where it still says the old deal, so edited wording is kept.
update rehearsal_settings
set rate_regular_text = 'Pay for 3 sessions and the 4th is free: three 1-hour sessions earn a free hour, three 3-hour sessions earn a free 3-hour block.'
where rate_regular_text like 'A weekly slot is 4 sessions for the price of 3%';
update rehearsal_settings
set public_facts_line = '1 hour $20 · 3 hours $50 · every 4th session free'
where public_facts_line like '3-hour blocks · sliding scale%';
