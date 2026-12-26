import { parseLocalTime, wallTimeToUtc } from './local-time.ts';
import { buildIcs, type IcsEvent } from './rehearsal/ics-out.ts';

// Shows -> the public-shows calendar feed. PURE: tested. The database side
// (which shows qualify, the token) is lib/public-shows-feed.ts.

const TIME_ZONE = 'America/Chicago';
const END_HOUR = 23; // every show ends at 11pm, whatever time doors are

export interface PublicFeedShow {
  catalogueId: string;
  title: string;
  date: string;
  doorsTime: string | null;
}

export function buildPublicShowsIcs(
  shows: PublicFeedShow[],
  opts: { now?: Date; warn?: (message: string) => void } = {},
): string {
  const warn = opts.warn ?? console.warn;
  const events: IcsEvent[] = [];
  for (const show of shows) {
    const doors = parseLocalTime(show.doorsTime);
    if (!doors || doors.hour >= END_HOUR) {
      const why = !show.doorsTime?.trim() ? 'no doors time' : `unusable doors time "${show.doorsTime}"`;
      warn(`[public-shows-feed] left out ${show.catalogueId} (${show.date}): ${why}`);
      continue;
    }
    events.push({
      // The catalogue id is frozen once a show is announced, so an edit
      // updates the subscriber's event instead of adding a second one.
      uid: show.catalogueId,
      start: wallTimeToUtc(show.date, doors.hour, doors.minute, TIME_ZONE),
      end: wallTimeToUtc(show.date, END_HOUR, 0, TIME_ZONE),
      summary: show.title,
    });
  }
  return buildIcs(events, { name: 'BIRDHAUS shows', product: 'Shows', refreshHourly: true, now: opts.now });
}
