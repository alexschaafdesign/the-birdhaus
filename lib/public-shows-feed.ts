import { randomBytes } from 'node:crypto';
import { sql } from './db';
import { SITE_URL } from './site';
import { buildPublicShowsIcs, type PublicFeedShow } from './public-shows-ics';

// Calendar feed of confirmed public shows only: announced, still on, not
// private. Beside the master calendar feed (lib/booking-feed.ts), with the
// same token model but its own token (migration 157), so sharing one never
// opens the other. Reads only the four columns it publishes.

const PAST_DAYS = 90; // same look-back as the master feed

function newToken() {
  return randomBytes(24).toString('base64url');
}

export function publicShowsFeedUrl(token: string) {
  return `${SITE_URL}/api/shows-calendar/${token}.ics`;
}

export async function getOrCreatePublicShowsFeedToken(): Promise<string> {
  const [live] = await sql<{ token: string }[]>`
    select token from public_shows_calendar_feeds where revoked_at is null
  `;
  if (live) return live.token;
  const [row] = await sql<{ token: string }[]>`
    insert into public_shows_calendar_feeds (token) values (${newToken()})
    on conflict do nothing
    returning token
  `;
  if (row) return row.token;
  // Lost a race with a concurrent first visit: use the winner's token.
  const [winner] = await sql<{ token: string }[]>`
    select token from public_shows_calendar_feeds where revoked_at is null
  `;
  return winner.token;
}

export async function resetPublicShowsFeedToken(): Promise<string> {
  return sql.begin(async (tx) => {
    await tx`update public_shows_calendar_feeds set revoked_at = now() where revoked_at is null`;
    const [row] = await tx<{ token: string }[]>`
      insert into public_shows_calendar_feeds (token) values (${newToken()}) returning token
    `;
    return row.token;
  });
}

export async function isLivePublicShowsFeedToken(token: string): Promise<boolean> {
  if (token.length < 32) return false;
  const [row] = await sql`
    select 1 as ok from public_shows_calendar_feeds where token = ${token} and revoked_at is null
  `;
  return Boolean(row);
}

export async function buildPublicShowsFeed(today: string): Promise<string> {
  const [y, m, d] = today.split('-').map(Number);
  const since = new Date(Date.UTC(y, m - 1, d - PAST_DAYS)).toISOString().slice(0, 10);
  // Rehearsals, blocks, open dates and private events live in other tables;
  // drafts and holds are unannounced shows.
  const shows = await sql<PublicFeedShow[]>`
    select catalogue_id as "catalogueId", title, date::text as date, doors_time as "doorsTime"
    from shows
    where status = 'scheduled' and announced and not is_private and date >= ${since}
    order by date asc, id asc
  `;
  return buildPublicShowsIcs(shows);
}
