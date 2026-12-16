-- How a band is billed on one show, when it differs from the band's own name:
-- a solo set billed "Alex Schaaf (Yellow Ostrich)" stays linked to Yellow
-- Ostrich (history, payouts, inputs) but displays as billed. Null = the band's
-- name. Additive + nullable.
alter table show_bands add column if not exists billed_as text;
