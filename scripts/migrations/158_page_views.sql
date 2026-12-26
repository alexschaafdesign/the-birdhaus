-- First-party site analytics (lib/visits): one row per public page view, shown
-- at /admin/visitors. No cookies, IPs, user agents or full referrers are kept.
-- `visitor` is a one-way hash salted with a random value that changes every
-- Central day and is then deleted, so it can count people within a day but
-- can't follow anyone from one day to the next. Additive: new tables only.
create table if not exists page_views (
  id bigint generated always as identity primary key,
  viewed_at timestamptz not null default now(),
  day date not null,                -- Central-time day
  path text not null,               -- public pages only, never a query string
  show_id bigint references shows(id) on delete set null,
  is_tickets boolean not null default false,  -- the show's /tickets page
  visitor text not null,
  source text,                      -- where the visit came from; null = direct
  device text not null check (device in ('phone', 'tablet', 'computer'))
);
create index if not exists page_views_day_idx on page_views (day);
create index if not exists page_views_visitor_idx on page_views (visitor, viewed_at);

create table if not exists page_view_salts (
  day date primary key,
  salt text not null
);
