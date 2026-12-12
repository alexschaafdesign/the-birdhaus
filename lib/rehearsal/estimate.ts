// Soft rate estimates for the informal rate card. PURE. Display-only: an
// estimate is never stored on a booking and never treated as owed.
//
// Cheapest mix of packages and the hourly rate (hourly charged per half hour).
// A package may cover more time than asked for (a 2.5-hour session can use a
// 3-hour package if that's cheaper). Every session is priced the same way,
// repeating or not (a band's special rate, if set, overrides it). The free
// session after 3 paid ones is separate: lib/rehearsal/free-sessions.ts.

export interface RateCardInput {
  rateHourlyCents: number;
  ratePackages: Array<{ minutes: number; cents: number }>;
}

export function estimateCents(minutes: number, r: RateCardInput): number {
  const units = Math.ceil(minutes / 30);
  const halfHour = r.rateHourlyCents / 2;
  const best: number[] = [0];
  for (let u = 1; u <= units; u++) {
    let b = best[u - 1] + halfHour;
    for (const p of r.ratePackages) {
      const pu = Math.ceil(p.minutes / 30);
      if (pu <= 0) continue;
      b = Math.min(b, p.cents + best[Math.max(0, u - pu)]);
    }
    best[u] = b;
  }
  return Math.round(best[units]);
}

export function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

export function hoursLabel(minutes: number): string {
  const h = minutes / 60;
  const n = Number.isInteger(h) ? String(h) : h.toFixed(1);
  return `${n} hour${h === 1 ? '' : 's'}`;
}

// The soft line shown on the review sheet and to Alex, per session:
//   "Usual rate for 3 hours: $50"
export function estimateLine(minutes: number, r: RateCardInput): string {
  return `Usual rate for ${hoursLabel(minutes)}: ${dollars(estimateCents(minutes, r))}`;
}

// The rate card as short lines, for /rehearsal and the invite email:
//   ["1 hour for $20", "3 hours for $50"]
export function rateCardLines(r: RateCardInput): string[] {
  return [
    `1 hour for ${dollars(r.rateHourlyCents)}`,
    ...[...r.ratePackages].sort((a, b) => a.minutes - b.minutes).map((p) => `${hoursLabel(p.minutes)} for ${dollars(p.cents)}`),
  ];
}

// The soft line for Alex (request email, Requests, morning email), or null
// when payments are on (real prices show instead) or estimates are off.
export function usualRateFor(
  start: Date,
  end: Date,
  s: RateCardInput & { paymentsEnabled: boolean; estimatesEnabled: boolean },
): string | null {
  if (s.paymentsEnabled || !s.estimatesEnabled) return null;
  return estimateLine(Math.round((end.getTime() - start.getTime()) / 60_000), s);
}

// "3 h", "1.5 h"
export function lengthLabel(start: Date, end: Date): string {
  const h = (end.getTime() - start.getTime()) / 3_600_000;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
}
