import { TIME_ZONE, addDays, chicagoDate } from '../rehearsal/availability.ts';
import { shortDay, timeRange } from '../rehearsal/format.ts';

// A Calendar session's start and end as the edit form's fields (Chicago wall
// time), and how it reads in a list. PURE. The inverse of parseBlackout
// (lib/rehearsal/blackouts.ts).

export interface SessionFields {
  date: string; // YYYY-MM-DD
  through: string; // last day; same as date unless all day over several days
  allDay: boolean;
  from: string; // HH:MM
  to: string; // HH:MM ('00:00' = midnight)
}

function wallTime(d: Date): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
}

export function sessionFields(start: Date, end: Date): SessionFields {
  const date = chicagoDate(start);
  const from = wallTime(start);
  const to = wallTime(end);
  if (from === '00:00' && to === '00:00') {
    // Times to offer if it's switched from all day to a start and end.
    return { date, through: addDays(chicagoDate(end), -1), allDay: true, from: '12:00', to: '18:00' };
  }
  return { date, through: date, allDay: false, from, to };
}

// The body the blackouts API takes. "To midnight" = the next day's 00:00.
export function sessionBody(f: SessionFields) {
  if (f.allDay) return { fromDate: f.date, toDate: f.through < f.date ? f.date : f.through, allDay: true };
  return { fromDate: f.date, toDate: f.to === '00:00' ? addDays(f.date, 1) : f.date, allDay: false, fromTime: f.from, toTime: f.to };
}

// "Wed 18 Nov, 12–6pm", "Wed 18 Nov, all day", "Wed 18 Nov – Fri 20 Nov, all day";
// with the year when it isn't this one.
export function sessionWhen(start: Date, end: Date, now: Date): string {
  const f = sessionFields(start, end);
  const last = f.allDay ? new Date(end.getTime() - 3_600_000) : start;
  const year = chicagoDate(last).slice(0, 4);
  const days = f.through === f.date ? shortDay(start) : `${shortDay(start)} – ${shortDay(last)}`;
  return `${days}${year === chicagoDate(now).slice(0, 4) ? '' : ` ${year}`}, ${f.allDay ? 'all day' : timeRange(start, end)}`;
}
