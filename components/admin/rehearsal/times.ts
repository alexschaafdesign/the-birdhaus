// Half-hour time choices for the admin rehearsal forms ("HH:MM", Chicago wall
// time) and how they read ("6pm", "6:30pm").

const pad = (n: number) => String(n).padStart(2, '0');

export const TIMES = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`);
// End choices: 12:30am … 11:30pm, then midnight ('00:00').
export const END_TIMES = [...TIMES.slice(1), '00:00'];

// The current time stays pickable even when it isn't on the half hour.
export const withCurrent = (list: string[], cur: string) => (list.includes(cur) ? list : [...list, cur].sort());

// End choices for a form whose saved end is `cur`; midnight stays last.
export const endTimesWith = (cur: string) => (END_TIMES.includes(cur) ? END_TIMES : [...withCurrent(TIMES.slice(1), cur), '00:00']);

export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${pad(m)}${suffix}`;
}

export function endClock(hhmm: string): string {
  return hhmm === '00:00' ? 'midnight' : clock(hhmm);
}
