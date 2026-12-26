import crypto from 'crypto';
import { sql } from '@/lib/db';
import { getTodayCentral } from '@/lib/shows';
import { showPath, type Device } from './classify';

// The day's random salt, made on the day's first view. Making a new one deletes
// the older ones, which is what stops a visitor being followed across days.
let cached: { day: string; salt: string } | null = null;
async function saltFor(day: string): Promise<string> {
  if (cached?.day === day) return cached.salt;
  const [row] = await sql<{ salt: string }[]>`
    insert into page_view_salts (day, salt) values (${day}, ${crypto.randomBytes(32).toString('hex')})
    on conflict (day) do update set salt = page_view_salts.salt
    returning salt
  `;
  await sql`delete from page_view_salts where day < ${day}`;
  cached = { day, salt: row.salt };
  return row.salt;
}

// More than this from one visitor in a minute isn't a person reading pages.
const MAX_PER_MINUTE = 30;

export async function recordView(view: {
  path: string;
  source: string | null;
  device: Device;
  ip: string;
  userAgent: string;
}): Promise<void> {
  let { path } = view;
  let showId: number | null = null;
  const show = showPath(path);
  if (show) {
    // An id or an old slug; stored under the id so both count as one page.
    const [row] = await sql<{ id: number; catalogueId: string }[]>`
      select id::int as id, catalogue_id as "catalogueId" from shows
      where (catalogue_id = ${show.param} or slug = ${show.param}) and announced
      limit 1
    `;
    if (!row) return;
    showId = row.id;
    path = `/shows/${row.catalogueId}${show.tickets ? '/tickets' : ''}`;
  }

  const day = getTodayCentral();
  const visitor = crypto
    .createHash('sha256')
    .update(`${await saltFor(day)}|${view.ip}|${view.userAgent}`)
    .digest('hex')
    .slice(0, 32);

  await sql`
    insert into page_views (day, path, show_id, is_tickets, visitor, source, device)
    select ${day}::date, ${path}::text, ${showId}::bigint, ${show?.tickets ?? false}::boolean,
           ${visitor}::text, ${view.source}::text, ${view.device}::text
    where (
      select count(*) from page_views
      where visitor = ${visitor} and viewed_at > now() - interval '1 minute'
    ) < ${MAX_PER_MINUTE}
  `;
}
