-- Upcoming shows with no online ticket cap get the new default of 50 (128 set
-- it for new shows only). Today = the venue's date (America/Chicago). Shows
-- that already have a cap keep it; past shows are left alone.

update shows
set ticket_limit = 50
where ticket_limit is null
  and date >= (now() at time zone 'America/Chicago')::date;
