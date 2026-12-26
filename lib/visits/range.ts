// The day arithmetic behind /admin/visitors. Pure; tested in range.test.ts.
// Days are "YYYY-MM-DD" in Central time.

export const RANGES = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 364, label: '12 months' },
] as const;

export function parseRange(raw: unknown): number {
  return RANGES.find((r) => String(r.days) === raw)?.days ?? 30;
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type DayCount = { day: string; visitors: number; views: number };
export type Bucket = { from: string; to: string; visitors: number; views: number };

// One bar per day, or per week over 90 days, with the empty days filled in.
export function bucketDays(rows: DayCount[], from: string, to: string, size: number): Bucket[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: Bucket[] = [];
  for (let start = from; start <= to; start = addDays(start, size)) {
    const last = addDays(start, size - 1);
    const b: Bucket = { from: start, to: last < to ? last : to, visitors: 0, views: 0 };
    for (let d = b.from; d <= b.to; d = addDays(d, 1)) {
      b.visitors += byDay.get(d)?.visitors ?? 0;
      b.views += byDay.get(d)?.views ?? 0;
    }
    out.push(b);
  }
  return out;
}
