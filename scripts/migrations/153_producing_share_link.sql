-- Producing: a private link a client can open to see their sessions and what
-- they owe (/producing/<token>). One live link per project; null = no link.
-- Replacing the token stops the old link working. Additive: one nullable
-- column. Nothing on shows, bands, settlements or submissions changes.
alter table producing_projects add column if not exists share_token text;
create unique index if not exists producing_projects_share_token_idx
  on producing_projects (share_token) where share_token is not null;
