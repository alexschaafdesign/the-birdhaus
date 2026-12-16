-- Rehearsal: the public /rehearsal page becomes a pitch (the alternative to
-- corporate rental rooms). A headline for the top of the page and a "why
-- here" list (one point per line, "Heading — detail"). Empty = the page's
-- built-in copy. Additive.

alter table rehearsal_settings add column if not exists public_headline text not null default ''
  check (char_length(public_headline) <= 200);
alter table rehearsal_settings add column if not exists public_why text not null default ''
  check (char_length(public_why) <= 5000);
