-- A show can be in more than one series: Winter Shindig 2026 Night Two was
-- also Fresh Cuts v7. Membership moves from shows.series_id/series_number
-- (132, never used by live code) to a join table with a night number per
-- series. Then Fresh Cuts becomes a series: its nights are linked from the
-- old slug convention (…-fresh-cuts-v10), and its intro copy (page_content
-- 'fresh-cuts') becomes the series' write-up.

create table if not exists show_series (
  show_id bigint not null references shows(id) on delete cascade,
  series_id bigint not null references series(id) on delete cascade,
  -- "Night 2" of this series. Optional; null = order by date only.
  night_number integer check (night_number > 0),
  created_at timestamptz not null default now(),
  primary key (show_id, series_id)
);

create index if not exists show_series_series_id_idx on show_series (series_id);

-- Carry over anything set through 132's columns, then drop them. No live
-- code has ever read or written them, so dropping in this deploy is safe.
insert into show_series (show_id, series_id, night_number)
select id, series_id, series_number from shows where series_id is not null
on conflict do nothing;

drop index if exists shows_series_id_idx;
alter table shows drop column if exists series_number;
alter table shows drop column if exists series_id;

-- ---- Fresh Cuts -------------------------------------------------------------

-- The intro copy, as markdown: the tagline as the series tagline, the body
-- paragraphs, then the values as a list under their heading. Stand-in text
-- ("tbd", "TODO", "…") is left out, as the old intro did. Falls back to the
-- copy that shipped in code (lib/page-content.ts) when there's no row.
with pc as (
  select coalesce((select content from page_content where key = 'fresh-cuts'), '{}'::jsonb) as c
),
placeholder as (
  select '^\s*(tbd|tba|tbc|todo|tk|placeholder|coming soon|lorem ipsum.*|\.\.\.|…)?[.!]*\s*$' as re
),
parts as (
  select
    nullif(trim(c->>'tagline'), '') as tagline,
    nullif(trim(c->>'valuesHeading'), '') as values_heading,
    case when jsonb_typeof(c->'body') = 'array' then c->'body' end as body,
    case when jsonb_typeof(c->'values') = 'array' then c->'values' end as vals
  from pc
),
defaults as (
  select
    'A recurring night built for first listens — new bands, new songs, and material that hasn''t left the practice space until now.' as tagline,
    jsonb_build_array(
      'Fresh Cuts is a showcase for what''s next. Every installment stacks the bill with emerging Twin Cities artists and asks each of them to bring something new — a debut set, an unreleased song, a side project''s first-ever show. It''s a low-stakes, high-energy room where trying something out in front of a crowd is the whole point.',
      'The series runs a few times a year, and the numbers keep climbing (we''re well past v1). Each night we record every set, so a band''s first pass at a new tune lives on in the archive.'
    ) as body,
    'What it adds to the scene' as values_heading,
    jsonb_build_array(
      'A first stage for newer bands who haven''t played out much yet.',
      'Room to road-test unreleased material with a live audience.',
      'Cross-pollination — mixed bills that introduce scenes to each other.',
      'A recorded set for every band, free and forever, in the Birdhaus archive.'
    ) as vals
),
copy as (
  select
    coalesce(p.tagline, d.tagline) as tagline,
    coalesce(p.body, d.body) as body,
    coalesce(p.values_heading, d.values_heading) as values_heading,
    coalesce(p.vals, d.vals) as vals
  from parts p, defaults d
),
md as (
  select
    case when c.tagline ~* r.re then null else c.tagline end as tagline,
    concat_ws(E'\n\n',
      (select nullif(string_agg(trim(b), E'\n\n' order by i), '')
         from jsonb_array_elements_text(c.body) with ordinality as t(b, i)
        where trim(b) !~* r.re),
      case
        when exists (select 1 from jsonb_array_elements_text(c.vals) v where trim(v) !~* r.re) then
          concat_ws(E'\n\n',
            case when c.values_heading ~* r.re then null else '## ' || c.values_heading end,
            (select string_agg('- ' || trim(v), E'\n' order by i)
               from jsonb_array_elements_text(c.vals) with ordinality as t(v, i)
              where trim(v) !~* r.re))
      end
    ) as description
  from copy c, placeholder r
)
insert into series (slug, name, tagline, description_markdown)
select 'fresh-cuts', 'Fresh Cuts', tagline, coalesce(description, '') from md
on conflict do nothing;

-- Its nights: every show whose slug carries the old convention, numbered from
-- the slug's version (…-fresh-cuts-v10 → 10). A Fresh Cuts night named some
-- other way is added from the show form.
insert into show_series (show_id, series_id, night_number)
select sh.id, s.id, nullif(substring(lower(sh.slug) from 'fresh-cuts-v(\d+)')::int, 0)
from shows sh
join series s on s.slug = 'fresh-cuts'
where lower(sh.slug) like '%fresh-cuts%'
on conflict do nothing;
