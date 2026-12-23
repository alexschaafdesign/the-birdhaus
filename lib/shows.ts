import type { ConfirmationCopy } from './confirmation-starter';
import { remark } from 'remark';
import html from 'remark-html';
import { sql } from './db';
import { guardTicketUrl } from './staging';
import { isHighDemand } from './high-demand';

// One entry in a show's photo gallery. `photographerId` references the
// photographers registry (050_photographers.sql); null means uncredited.
// Stored in the `photos` jsonb column — legacy rows hold bare URL strings and
// are normalized to this shape on read (see normalizePhotosInput).
// A type alias (not an interface) so it satisfies the DB layer's JSONValue
// constraint when written to the `photos` jsonb column — interfaces lack the
// implicit index signature that structural check requires.
export type ShowPhoto = {
  url: string;
  photographerId: number | null;
  // Optional (096-era archive): the band whose set this photo is from. Absent
  // = a night-level photo. Same shape as videos' bandIds, one band per photo.
  bandId?: number;
};

export type ShowStatus = 'scheduled' | 'cancelled' | 'postponed';

export interface Show {
  id: number;
  slug: string;
  // The night's catalogue id, BH-YYMMDD (097) — the public URL, /shows/BH-…
  // Minted by the DB; frozen once the show is announced or past.
  catalogueId: string;
  status: ShowStatus;
  // A postponed show's replacement (status = 'postponed' only).
  rescheduledTo?: number;
  title: string;
  date: string;
  doorsTime?: string;
  showTime?: string;
  flyer?: string;
  // notes: the set's free-text note (show_bands.notes), sent by the admin form;
  // never stored in the bands JSONB. billedAs: how the band is billed on this
  // show only (show_bands.billed_as), e.g. a solo set; absent = its name.
  // Display it with billedName().
  bands: Array<{ name: string; instagram?: string; bio?: string; photo?: string; bandId?: number; setStart?: string; setEnd?: string; notes?: string; billedAs?: string }> | string[];
  description?: string;
  photographer?: string | { name: string; instagram?: string };
  rsvpUrl?: string;
  ticketUrl?: string;
  externalTicketUrl?: string;
  rsvpForm?: boolean;
  videos: Array<{ youtube: string; title: string; bandIds?: number[] }>;
  // bandId (optional): the set this recording belongs to; absent = the night.
  audio?: Array<{ bandcamp: string; title: string; bandId?: number }>;
  photos?: ShowPhoto[];
  photoFolder?: string;
  photoCredit?: string;
  content: string;
  announced?: boolean;
  soundEngineerName?: string;
  doorPersonName?: string;
  targetBandCount: number;
  ignoredHealthChecks: string[];
  advanceSent?: boolean;
  // The home and series lists show the title instead of the band names (150).
  titleInLists: boolean;
  // Cap on online ticket sales. undefined = no cap. See migration 073 and
  // getTicketAvailability().
  ticketLimit?: number;
  // The series this night is part of (show_series, 133), each with its own
  // "Night N". Fresh Cuts is one of them (slug 'fresh-cuts').
  series: ShowSeries[];
}

export interface ShowSeries {
  seriesId: number;
  slug: string;
  name: string;
  nightNumber?: number;
}

interface ShowRow {
  id: number;
  slug: string;
  catalogue_id: string;
  status: ShowStatus;
  rescheduled_to: number | string | null;
  title: string;
  date: string;
  doors_time: string | null;
  show_time: string | null;
  flyer: string | null;
  bands: unknown;
  description: string | null;
  photographer: unknown;
  rsvp_url: string | null;
  ticket_url: string | null;
  external_ticket_url: string | null;
  rsvp_form: boolean;
  videos: unknown;
  audio: unknown;
  photos: unknown;
  photo_folder: string | null;
  photo_credit: string | null;
  content_markdown: string;
  announced: boolean;
  sound_engineer_name: string | null;
  door_person_name: string | null;
  target_band_count: number;
  ignored_health_checks: unknown;
  advance_sent: boolean;
  title_in_lists: boolean;
  ticket_limit: number | null;
  series?: unknown;
}

export async function renderMarkdown(markdown: string): Promise<string> {
  const processed = await remark().use(html).process(markdown);
  return processed.toString();
}

// Rendering the markdown body is the expensive part of mapping a row, and only
// the single-show detail page ever reads `content`. List callers (home, archive,
// videos, sitemap, generateStaticParams, ...) don't, so they skip it — otherwise
// getAllShows would run remark once per show on every request for nothing.
async function rowToShow(row: ShowRow, renderContent = false): Promise<Show> {
  return {
    id: row.id,
    slug: row.slug,
    catalogueId: row.catalogue_id,
    status: row.status,
    rescheduledTo: row.rescheduled_to != null ? Number(row.rescheduled_to) : undefined,
    title: row.title,
    date: row.date,
    doorsTime: row.doors_time ?? undefined,
    showTime: row.show_time ?? undefined,
    flyer: row.flyer ?? undefined,
    bands: (row.bands as Show['bands']) ?? [],
    description: row.description ?? undefined,
    photographer: (row.photographer as Show['photographer']) ?? undefined,
    rsvpUrl: row.rsvp_url ?? undefined,
    // Public-facing, so passed through the staging guard: off production a
    // stored Square link becomes the show's /checkout (disabled) path. The
    // admin form reads the raw columns itself and saves those, never these.
    ticketUrl: guardTicketUrl(row.ticket_url ?? undefined, row.catalogue_id ?? row.slug),
    externalTicketUrl: guardTicketUrl(row.external_ticket_url ?? undefined, row.catalogue_id ?? row.slug),
    rsvpForm: row.rsvp_form,
    videos: (row.videos as Show['videos']) ?? [],
    audio: (row.audio as Show['audio']) ?? [],
    photos: normalizePhotosInput(row.photos),
    photoFolder: row.photo_folder ?? undefined,
    photoCredit: row.photo_credit ?? undefined,
    content: renderContent ? await renderMarkdown(row.content_markdown) : '',
    announced: row.announced,
    soundEngineerName: row.sound_engineer_name ?? undefined,
    doorPersonName: row.door_person_name ?? undefined,
    targetBandCount: row.target_band_count,
    ignoredHealthChecks: (row.ignored_health_checks as string[]) ?? [],
    advanceSent: row.advance_sent,
    titleInLists: row.title_in_lists,
    ticketLimit: row.ticket_limit ?? undefined,
    series: ((row.series as Array<{ seriesId: number | string; slug: string; name: string; nightNumber?: number }>) ?? []).map(
      (m) => ({ ...m, seriesId: Number(m.seriesId) })
    ),
  };
}

// Online ticket availability for a show. `sold` is the sum of completed advance
// ticket_purchases quantities (the same source as the admin "tickets sold"
// pill); door QR, cash and Venmo don't count. `credited` is
// the extra heads from per-RSVP manual credits — for each RSVP the admin marked
// with credited_tickets, max(0, credited − what that RSVP actually bought) —
// covering people who RSVP'd for a bigger party than they bought tickets for.
// `effective` = sold + credited, which is what capacity is measured against.
// `limit` is the show's cap (null when uncapped). `remaining` is null when
// uncapped, else clamped at 0. `soldOut` is true only when a cap is set and
// effective reaches it. `rsvpGuests` is every RSVP's party size summed, and
// `highDemand` is lib/high-demand's "more RSVPs than room".
export type TicketAvailability = {
  limit: number | null;
  sold: number;
  credited: number;
  effective: number;
  remaining: number | null;
  soldOut: boolean;
  rsvpGuests: number;
  highDemand: boolean;
};

export async function getTicketAvailability(
  showId: number,
  limit: number | null | undefined,
): Promise<TicketAvailability> {
  const [row] = await sql<{ sold: number; credited: number; rsvpGuests: number }[]>`
    select
      coalesce((select sum(guests) from rsvps where show_id = ${showId}), 0)::int as "rsvpGuests",
      coalesce((
        select sum(quantity) from ticket_purchases
        where show_id = ${showId} and status = 'completed' and channel = 'advance'
      ), 0)::int as sold,
      coalesce((
        select sum(greatest(0, r.credited_tickets - coalesce(b.bought, 0)))
        from rsvps r
        left join lateral (
          select sum(tp.quantity) as bought
          from ticket_purchases tp
          where tp.show_id = ${showId} and tp.status = 'completed' and tp.channel = 'advance'
            and (
              lower(tp.buyer_email) = lower(r.email)
              or (r.buyer_email is not null and lower(tp.buyer_email) = r.buyer_email)
            )
        ) b on true
        where r.show_id = ${showId} and r.credited_tickets is not null
      ), 0)::int as credited
  `;
  const sold = row?.sold ?? 0;
  const credited = row?.credited ?? 0;
  const effective = sold + credited;
  const cap = typeof limit === 'number' ? limit : null;
  const remaining = cap === null ? null : Math.max(0, cap - effective);
  const rsvpGuests = row?.rsvpGuests ?? 0;
  return {
    limit: cap,
    sold,
    credited,
    effective,
    remaining,
    soldOut: remaining !== null && remaining <= 0,
    rsvpGuests,
    highDemand: isHighDemand({ limit: cap, effective, rsvpGuests }),
  };
}

// Which of these shows are sold out, in one query for lists. Same rule as
// getTicketAvailability().soldOut: keep the two in step.
export async function getSoldOutShowIds(showIds: number[]): Promise<Set<number>> {
  if (showIds.length === 0) return new Set();
  const rows = await sql<{ id: number }[]>`
    select s.id::int as id
    from shows s
    where s.id in ${sql(showIds)}
      and s.ticket_limit is not null
      and s.ticket_limit <= coalesce((
        select sum(quantity) from ticket_purchases
        where show_id = s.id and status = 'completed' and channel = 'advance'
      ), 0) + coalesce((
        select sum(greatest(0, r.credited_tickets - coalesce(b.bought, 0)))
        from rsvps r
        left join lateral (
          select sum(tp.quantity) as bought
          from ticket_purchases tp
          where tp.show_id = s.id and tp.status = 'completed' and tp.channel = 'advance'
            and (
              lower(tp.buyer_email) = lower(r.email)
              or (r.buyer_email is not null and lower(tp.buyer_email) = r.buyer_email)
            )
        ) b on true
        where r.show_id = s.id and r.credited_tickets is not null
      ), 0)
  `;
  return new Set(rows.map((r) => r.id));
}

// Aggregates show_bands -> bands into the same shape the bands JSONB column
// used to hold, so this join is a drop-in replacement wherever shows.bands
// was read. json_strip_nulls drops absent optional fields (instagram/bio/photo)
// instead of leaving them as explicit nulls, matching the old JSONB's shape.
// Every shows column a query returns. Listed, never `*`: through Neon's pooler a `select *` keeps returning the old
// shape from a cached prepared statement after a migration adds a column, and
// fails ("cached plan must not change result type") — see CLAUDE.md.
// Not listed: `date` (always selected as `date::text as date`) and the legacy
// `bands` / `videos` JSONB copies — reads take those from bandsJoinFragment /
// videosJoinFragment, and writes that return the row name them explicitly.
// Use as ${sql(SHOW_COLUMNS)} (or ${tx(SHOW_COLUMNS)} inside a transaction).
export const SHOW_COLUMNS = [
  'id', 'slug', 'title', 'doors_time', 'show_time', 'flyer', 'description', 'photographer',
  'rsvp_url', 'ticket_url', 'external_ticket_url', 'rsvp_form', 'audio', 'photos', 'photo_folder',
  'photo_credit', 'content_markdown', 'announced', 'created_at', 'updated_at', 'sound_engineer_name',
  'target_band_count', 'ignored_health_checks', 'advance_sent', 'square_item_id', 'square_image_id',
  'share_token', 'walkin_count', 'door_token', 'door_person_name', 'ticket_limit', 'photographer_id',
  'catalogue_id', 'status', 'rescheduled_to', 'needs_sound_engineer', 'confirmation_note',
  'title_in_lists', 'rsvp_email_subject', 'rsvp_email_body', 'donation_email_subject', 'donation_email_body',
];

// The show's series memberships as JSON (Show.series), first-joined first.
export function seriesJoinFragment() {
  return sql`
    coalesce((
      select json_strip_nulls(json_agg(json_build_object(
        'seriesId', se.id, 'slug', se.slug, 'name', se.name, 'nightNumber', ss.night_number
      ) order by ss.created_at, se.id))
      from show_series ss
      join series se on se.id = ss.series_id
      where ss.show_id = shows.id
    ), '[]'::json) as series
  `;
}

// A fresh fragment per call site, per postgres.js's dynamic composition pattern.
// Exported so other raw-SQL reads of shows (admin routes/pages) can reuse it.
export function bandsJoinFragment() {
  return sql`
    coalesce((
      select json_strip_nulls(json_agg(json_build_object(
        'bandId', b.id, 'name', b.name, 'instagram', b.instagram, 'bio', b.bio, 'photo', b.photo,
        'setStart', sb.set_start, 'setEnd', sb.set_end, 'billedAs', sb.billed_as
      ) order by sb.sort_order))
      from show_bands sb
      join bands b on b.id = sb.band_id
      where sb.show_id = shows.id
    ), '[]'::json) as bands
  `;
}

// Same drop-in-replacement approach as bandsJoinFragment, for show_videos ->
// videos. A video can be tagged to more than one band (e.g. a collaborative
// set), so each entry carries the full ordered list of band_videos ids. The
// json_agg returns null when a video has no band tags, which json_strip_nulls
// then drops, leaving `bandIds` absent rather than an empty array.
export function videosJoinFragment() {
  return sql`
    coalesce((
      select json_strip_nulls(json_agg(json_build_object(
        'youtube', v.youtube,
        'title', v.title,
        'bandIds', (
          select json_agg(bv.band_id order by bv.sort_order)
          from band_videos bv
          where bv.video_id = v.id
        )
      ) order by sv.sort_order))
      from show_videos sv
      join videos v on v.id = sv.video_id
      where sv.show_id = shows.id
    ), '[]'::json) as videos
  `;
}

// The show's own text for its RSVP confirmation email. Read on its own, not
// part of Show: it's for people who signed up, and Show objects feed public
// pages. (The Square webhook reads the donation email's.)
export async function getRsvpEmailCopy(showId: number): Promise<ConfirmationCopy> {
  const [row] = await sql<ConfirmationCopy[]>`
    select confirmation_note as note, rsvp_email_subject as subject, rsvp_email_body as body
    from shows where id = ${showId}
  `;
  return row ?? {};
}

export async function getAllShows(): Promise<Show[]> {
  const rows = await sql<ShowRow[]>`
    select ${sql(SHOW_COLUMNS)}, date::text as date, ${bandsJoinFragment()}, ${videosJoinFragment()}, ${seriesJoinFragment()}
    from shows
    order by shows.date asc
  `;
  return Promise.all(rows.map((row) => rowToShow(row)));
}

// Slugs are stored as entered and matched exactly, so a link whose case
// differs from the stored slug (e.g. an old link from before a slug was
// lowercased) misses. Returns the stored slug when exactly one show matches
// case-insensitively — the caller redirects to it — else null. Slug uniqueness
// is case-sensitive, so two case-only variants would be ambiguous: no match.
export async function findShowSlugIgnoringCase(slug: string): Promise<string | null> {
  const rows = await sql<Array<{ slug: string }>>`
    select slug from shows where lower(slug) = lower(${slug}) limit 2
  `;
  return rows.length === 1 ? rows[0].slug : null;
}

export async function getShowBySlug(slug: string): Promise<Show | null> {
  const [row] = await sql<ShowRow[]>`
    select ${sql(SHOW_COLUMNS)}, date::text as date, ${bandsJoinFragment()}, ${videosJoinFragment()}, ${seriesJoinFragment()}
    from shows
    where slug = ${slug}
    limit 1
  `;
  if (!row) return null;
  return rowToShow(row, true); // detail page reads `content`
}

// The show page's own read (/shows/BH-…): the stored catalogue id, exactly.
export async function getShowByCatalogueId(catalogueId: string): Promise<Show | null> {
  const [row] = await sql<ShowRow[]>`
    select ${sql(SHOW_COLUMNS)}, date::text as date, ${bandsJoinFragment()}, ${videosJoinFragment()}, ${seriesJoinFragment()}
    from shows
    where catalogue_id = ${catalogueId}
    limit 1
  `;
  if (!row) return null;
  return rowToShow(row, true); // detail page reads `content`
}

// An old slug URL (flyers, emails, links from before /shows/BH-…) → the
// show's catalogue id, so the caller can 308 there. Exact match first, then
// case-insensitive when exactly one show matches (same rule as
// findShowSlugIgnoringCase). Also returns `announced`/`date` so the caller can
// keep an unannounced upcoming show hidden.
export async function findShowBySlugIgnoringCase(
  slug: string
): Promise<{ catalogueId: string; announced: boolean; date: string } | null> {
  const rows = await sql<Array<{ catalogue_id: string; announced: boolean; date: string; exact: boolean }>>`
    select catalogue_id, announced, date::text as date, slug = ${slug} as exact
    from shows
    where lower(slug) = lower(${slug})
    order by (slug = ${slug}) desc
    limit 2
  `;
  const hit = rows[0]?.exact ? rows[0] : rows.length === 1 ? rows[0] : null;
  return hit ? { catalogueId: hit.catalogue_id, announced: hit.announced, date: hit.date } : null;
}

// /shows/[id]/tickets and /shows/[id]/checkout take either a catalogue id
// (BH-…, any casing) or an old slug in their segment. The ticket code keys on
// the slug, so this hands it the slug and leaves the rest untouched: an id
// resolves to its show's stored slug; anything else passes through as given
// (the existing case-insensitive slug handling then applies).
export async function slugForShowParam(param: string): Promise<string> {
  let value = param;
  try {
    value = decodeURIComponent(param);
  } catch {}
  const bh = value.match(/^bh-(\d{6})([a-z]?)$/i);
  if (!bh) return value;
  const [row] = await sql<Array<{ slug: string }>>`
    select slug from shows where catalogue_id = ${`BH-${bh[1]}${bh[2].toLowerCase()}`} limit 1
  `;
  return row?.slug ?? value;
}

export async function getShowById(id: number): Promise<Show | null> {
  const [row] = await sql<ShowRow[]>`
    select ${sql(SHOW_COLUMNS)}, date::text as date, ${bandsJoinFragment()}, ${videosJoinFragment()}, ${seriesJoinFragment()}
    from shows
    where id = ${id}
    limit 1
  `;
  if (!row) return null;
  return rowToShow(row);
}

// Today's date in Central Time as "YYYY-MM-DD". Because show.date is also stored
// as "YYYY-MM-DD", these can be compared lexicographically: a show is upcoming while
// show.date >= getTodayCentral(), and flips to past at midnight Central (i.e. right
// after 11:59pm on the day of the show).
export function getTodayCentral(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
}

// The night it is right now, as "YYYY-MM-DD": today in Central Time, except
// that a night lasts until 5am the morning after, so a late show stays
// "tonight" past midnight instead of flipping to the archive mid-set. Compare
// to show.date the same way as getTodayCentral: date > night is upcoming,
// date === night is tonight, date < night is past. (Off by an hour on the two
// DST-change nights, at 2am — harmless at a 5am cutoff.)
export const NIGHT_ENDS_AT_HOUR = 5;
export function getNightDateCentral(now: Date = new Date()): string {
  return new Date(now.getTime() - NIGHT_ENDS_AT_HOUR * 3_600_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Chicago',
  });
}

// Derives a URL slug from a show's date and title, e.g. "2026-08-15" + "Hairless
// Twin / Greydeer" -> "2026-08-15-hairless-twin-greydeer" — mirrors the naming
// convention already used by the hand-authored content/shows/*.md filenames.
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Falls back to the default 3-band bill assumption for missing/invalid input,
// rather than rejecting the request — this field is a soft planning aid, not
// something worth failing a save over.
export function normalizeTargetBandCount(input: unknown): number {
  const n = Number(input);
  return Number.isInteger(n) && n >= 1 ? n : 3;
}

// bands.id is bigserial, so the postgres driver has always serialized it as a
// string over JSON — every show saved before that was caught has a numeric-string
// bandId baked into its stored bands/videos JSON. Coerce those back to real numbers
// before validating, so simply re-saving an existing show self-heals its data
// instead of getting rejected by the (correctly) strict number check below.
function coerceBandId(value: unknown): unknown {
  return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
}

export function normalizeBandIds(input: unknown): unknown {
  if (!Array.isArray(input)) return input;
  return input.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const e = entry as Record<string, unknown>;
    let next = entry;
    // Bands carry a single bandId; videos carry a bandIds array — coerce both
    // so numeric-string ids from older JSONB self-heal on re-save.
    if ('bandId' in e) next = { ...next, bandId: coerceBandId(e.bandId) };
    if (Array.isArray(e.bandIds)) next = { ...next, bandIds: e.bandIds.map(coerceBandId) };
    return next;
  });
}

export function isValidBandsInput(input: unknown): input is Show['bands'] {
  return (
    Array.isArray(input) &&
    input.every((band) => {
      if (typeof band === 'string') return true;
      if (!band || typeof band !== 'object') return false;
      const b = band as Record<string, unknown>;
      return (
        typeof b.name === 'string' &&
        (b.instagram === undefined || typeof b.instagram === 'string') &&
        (b.bio === undefined || typeof b.bio === 'string') &&
        (b.photo === undefined || typeof b.photo === 'string') &&
        (b.notes === undefined || typeof b.notes === 'string') &&
        (b.billedAs === undefined || typeof b.billedAs === 'string') &&
        (b.bandId === undefined || (typeof b.bandId === 'number' && Number.isInteger(b.bandId)))
      );
    })
  );
}

function isOptionalIntArray(value: unknown): boolean {
  return value === undefined || (Array.isArray(value) && value.every((n) => typeof n === 'number' && Number.isInteger(n)));
}

export function isValidVideosInput(input: unknown): input is Show['videos'] {
  return (
    Array.isArray(input) &&
    input.every((video) => {
      if (!video || typeof video !== 'object') return false;
      const v = video as Record<string, unknown>;
      return (
        typeof v.youtube === 'string' &&
        typeof v.title === 'string' &&
        // bandIndexes is the transient form input (positions in the lineup);
        // bandIds is the resolved shape. Accept either, both optional.
        isOptionalIntArray(v.bandIndexes) &&
        isOptionalIntArray(v.bandIds)
      );
    })
  );
}

export function isValidAudioInput(input: unknown): input is NonNullable<Show['audio']> {
  return (
    Array.isArray(input) &&
    input.every(
      (audio) =>
        !!audio &&
        typeof audio === 'object' &&
        typeof (audio as Record<string, unknown>).bandcamp === 'string' &&
        typeof (audio as Record<string, unknown>).title === 'string'
    )
  );
}

// Normalizes an incoming photos value into the ShowPhoto[] shape stored in the
// `photos` jsonb column. Accepts both the legacy `string[]` form (bare URLs,
// mapped to uncredited entries) and the current `[{ url, photographerId }]`
// form. Entries missing a usable url are dropped rather than rejected, and a
// non-numeric photographerId falls back to null (uncredited). Used on both the
// write path (validating admin input) and the read path (rowToShow).
export function normalizePhotosInput(input: unknown): ShowPhoto[] {
  if (!Array.isArray(input)) return [];
  const out: ShowPhoto[] = [];
  for (const entry of input) {
    if (typeof entry === 'string') {
      const url = entry.trim();
      if (url) out.push({ url, photographerId: null });
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const url = typeof obj.url === 'string' ? obj.url.trim() : '';
      if (!url) continue;
      const pid = obj.photographerId;
      const photographerId =
        typeof pid === 'number' && Number.isFinite(pid) ? pid : null;
      // Keep a set tag through every read and admin save; only a real number
      // counts, and the key is omitted (not null) when untagged.
      const bid = obj.bandId;
      const bandId = typeof bid === 'number' && Number.isFinite(bid) ? bid : undefined;
      out.push(bandId === undefined ? { url, photographerId } : { url, photographerId, bandId });
    }
  }
  return out;
}

export function isValidIgnoredHealthChecksInput(input: unknown): input is string[] {
  return Array.isArray(input) && input.every((key) => typeof key === 'string');
}

// Normalizes an incoming photographer value (string, object, or empty) down to the
// object shape the admin form always writes. Garbage input (wrong type) is
// treated as "no photographer" rather than rejected outright.
export function normalizePhotographerInput(
  input: unknown
): { name: string; instagram?: string } | null {
  if (input == null) return null;
  if (typeof input === 'string') {
    const name = input.trim();
    return name ? { name } : null;
  }
  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name) return null;
    const instagram = typeof obj.instagram === 'string' ? obj.instagram.trim() : '';
    return instagram ? { name, instagram } : { name };
  }
  return null;
}
