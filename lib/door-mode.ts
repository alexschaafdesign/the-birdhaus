// Door mode: /shows/<id>/tickets?door=1, the page behind the QR code on the
// printed door sign. It only switches on for the night itself, from midnight
// (Central) on the show date until 6am the next morning. Outside that, ?door=1
// is the normal page. Checked on the server by both /tickets and /checkout,
// never trusted from the URL. PURE: tested.

import { wallTimeToUtc } from './local-time.ts';

const TIME_ZONE = 'America/Chicago';
export const DOOR_CLOSES_AT_HOUR = 6;

// The Square order's reference_id for a door donation (RSVP ones are
// `rsvp:<id>`, lib/rsvp-ref). The webhook saves these as channel 'door'.
export const DOOR_ORDER_REFERENCE = 'door';

export type PurchaseChannel = 'advance' | 'door';

export function channelFromOrderReference(ref: string | null | undefined): PurchaseChannel {
  return ref === DOOR_ORDER_REFERENCE ? 'door' : 'advance';
}

function nextDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

// `showDate` is the venue's YYYY-MM-DD.
export function isDoorNight(showDate: string, now: Date = new Date()): boolean {
  const opens = wallTimeToUtc(showDate, 0, 0, TIME_ZONE);
  const closes = wallTimeToUtc(nextDay(showDate), DOOR_CLOSES_AT_HOUR, 0, TIME_ZONE);
  return now >= opens && now < closes;
}

export function isDoorMode(doorParam: string | null | undefined, showDate: string, now: Date = new Date()): boolean {
  return doorParam === '1' && isDoorNight(showDate, now);
}

// The suggested $20 first, then the rest as they come.
export function doorTierOrder<T extends { amountCents: number }>(tiers: T[]): T[] {
  return [...tiers.filter((t) => t.amountCents === 2000), ...tiers.filter((t) => t.amountCents !== 2000)];
}
