// What the printed door sign says and where its QR codes go. PURE: tested.
// Drawn by components/admin/DoorSignPdfDocument; summed up on the Day of tab.

import { formatPct, type SettlementValues } from './settlements.ts';
import { venmoPayUrl } from './venmo.ts';

export const DOOR_VENMO_HANDLE = '@thebirdhaus';

export type Deal = Pick<SettlementValues, 'dealType' | 'dealThreshold' | 'artistSplitPct'>;

// "$100", "$1,000", "$62.50".
function dollars(n: number): string {
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
  });
}

const COSTS = 'to help defray costs (sound engineer, snacks, etc)';

// The sign's sentence about where the money goes. It has to be true for the
// show's own deal (lib/settlements dealForShow).
export function dealSentence({ dealType, dealThreshold, artistSplitPct }: Deal): string {
  const first = dealType === 'venue_guarantee_then_split' && dealThreshold > 0 ? dollars(dealThreshold) : null;
  if (artistSplitPct <= 0) return `The door money goes to the venue ${COSTS}`;
  if (artistSplitPct >= 100) {
    return first
      ? `The door money goes to the bands - after the first ${first}, which goes to the venue ${COSTS}`
      : 'All of the door money goes to the bands';
  }
  const split = `The door money is split between the bands (${formatPct(artistSplitPct)}%) and the venue (${formatPct(100 - artistSplitPct)}%)`;
  return first
    ? `${split} - after the first ${first}, which goes to the venue ${COSTS}`
    : `${split}. The venue's share goes ${COSTS}`;
}

// The note is the same wording for every show, with its date:
// "Birdhaus show donation - Jan 07 2027".
// Non-breaking spaces: Venmo's redirect into its app turns ordinary ones into
// "+", and the app shows those as typed.
export function doorVenmoUrl(date: string): string {
  const [year, , day] = date.split('-');
  const name = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  const memo = `Birdhaus show donation - ${name} ${day} ${year}`.replace(/ /g, '\u00a0');
  return venmoPayUrl(DOOR_VENMO_HANDLE, null, memo);
}

// Our own page, not a Square link: those are single-use. It makes a fresh
// checkout for each person (lib/door-mode).
export function doorTicketsUrl(siteUrl: string, catalogueId: string): string {
  return `${siteUrl}/shows/${encodeURIComponent(catalogueId)}/tickets?door=1`;
}

// The small line at the foot, so the wrong night's sign doesn't go out:
// "Winter Shindig · Friday, January 8, 2027 · BH-270108". A long title gives
// way; the date and id never do.
export function whichShowLine(v: { title: string; date: string; catalogueId: string }, maxChars = 94): string {
  const day = new Date(`${v.date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const rest = ` · ${day} · ${v.catalogueId}`;
  const title = v.title.replace(/\s+/g, ' ').trim();
  const room = maxChars - rest.length;
  return (title.length > room ? `${title.slice(0, room - 1).trimEnd()}…` : title) + rest;
}

export function doorSignFilename(catalogueId: string): string {
  return `${catalogueId}_door-sign.pdf`;
}
