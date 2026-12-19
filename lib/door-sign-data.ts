import { sql } from './db';
import { dealSentence, doorTicketsUrl, doorVenmoUrl } from './door-sign';
import { dealForShow, type SettlementDbRow } from './settlements';
import { SITE_URL } from './site';

export type DoorSign = {
  catalogueId: string;
  title: string;
  date: string;
  dealSentence: string;
  venmoUrl: string;
  // Null until the show has Square tiers: no code beats a dead one.
  ticketsUrl: string | null;
};

// Everything on one show's door sign, from the show as it is now. Read by the
// Day of tab and the PDF route; nothing is stored.
export async function getDoorSign(showId: number): Promise<DoorSign | null> {
  const [show] = await sql<{ title: string; date: string; catalogueId: string; hasTiers: boolean }[]>`
    select title, date::text as date, catalogue_id as "catalogueId",
      exists (
        select 1 from show_square_links l where l.show_id = shows.id and l.square_variation_id is not null
      ) as "hasTiers"
    from shows where id = ${showId}
  `;
  if (!show) return null;
  const [settlement] = await sql<
    Pick<SettlementDbRow, 'paid_flags_only' | 'deal_type' | 'deal_threshold' | 'artist_split_pct'>[]
  >`
    select paid_flags_only, deal_type, deal_threshold, artist_split_pct from settlements where show_id = ${showId}
  `;
  return {
    catalogueId: show.catalogueId,
    title: show.title,
    date: show.date,
    dealSentence: dealSentence(dealForShow(settlement)),
    venmoUrl: doorVenmoUrl(show.catalogueId, show.title),
    ticketsUrl: show.hasTiers ? doorTicketsUrl(SITE_URL, show.catalogueId) : null,
  };
}
