-- Per show: the home and series lists show its title instead of the band
-- names ("Ambient Book Rave (ft. Nikki Lemire)"). Off = the lineup, as
-- before. Additive only: one new boolean on shows; no existing column changes.
alter table shows add column if not exists title_in_lists boolean not null default false;
