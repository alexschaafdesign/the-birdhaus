// Free sessions: every 3 paid sessions of a length earn one free session of
// the same length. PURE (loading and saving live in free-sessions-data.ts).
//
// - Only 1-hour and 3-hour sessions count, each length on its own, so three
//   1-hour sessions can't earn a 3-hour one.
// - A session counts once it's marked paid. Comped, refunded and free ones don't.
// - A free session goes to the band's earliest unpaid session after the paid
//   ones that earned it. With none booked it waits for their next booking.
// - A session that's already free stays free while the band has still earned it.
// - Comped bands and bands with a special rate aren't part of this.

export const PAID_PER_FREE = 3;
export const FREE_LENGTHS = [60, 180];

export interface FreeInput {
  id: number;
  startsAt: Date;
  endsAt: Date;
  paymentStatus: string;
}

export interface FreeCard {
  minutes: number;
  paid: number; // paid sessions of this length, ever
  toward: number; // of those, how many count toward the next free one (0–2)
  available: number; // earned but not on a booking yet
  used: number; // free sessions booked or played
}

const minutesOf = (s: FreeInput) => Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60_000);
const byStart = (a: FreeInput, b: FreeInput) => a.startsAt.getTime() - b.startsAt.getTime() || a.id - b.id;

function ofLength(sessions: FreeInput[], minutes: number) {
  const list = sessions.filter((s) => minutesOf(s) === minutes).sort(byStart);
  return {
    paid: list.filter((s) => s.paymentStatus === 'paid'),
    free: list.filter((s) => s.paymentStatus === 'free'),
    unpaid: list.filter((s) => s.paymentStatus === 'unpaid'),
  };
}

// Walks the unpaid sessions in date order and returns the ones that are free.
// assumePaid: take the others as paid when their time comes, to see ahead.
function assign(paid: FreeInput[], used: number, unpaid: FreeInput[], assumePaid: boolean): number[] {
  const counted = [...paid];
  const out: number[] = [];
  let n = used;
  for (const u of unpaid) {
    const earnedBy = counted[PAID_PER_FREE * (n + 1) - 1];
    if (earnedBy && earnedBy.startsAt < u.startsAt) {
      out.push(u.id);
      n += 1;
    } else if (assumePaid) {
      counted.push(u);
      counted.sort(byStart);
    }
  }
  return out;
}

// What has to change on a band's confirmed sessions: `free` to mark free,
// `unfree` to put back to unpaid (a payment was undone or refunded).
export function planFree(sessions: FreeInput[]): { free: number[]; unfree: number[] } {
  const out = { free: [] as number[], unfree: [] as number[] };
  // A free session moved to a length that earns nothing is no longer free.
  for (const s of sessions) {
    if (s.paymentStatus === 'free' && !FREE_LENGTHS.includes(minutesOf(s))) out.unfree.push(s.id);
  }
  for (const minutes of FREE_LENGTHS) {
    const { paid, free, unpaid } = ofLength(sessions, minutes);
    const earned = Math.floor(paid.length / PAID_PER_FREE);
    if (free.length > earned) out.unfree.push(...free.slice(earned).map((s) => s.id));
    else out.free.push(...assign(paid, free.length, unpaid, false));
  }
  return out;
}

// Unpaid sessions that will turn free if the band pays for the ones before
// them. For showing ahead and for expected income; never saved.
export function projectedFree(sessions: FreeInput[]): number[] {
  return FREE_LENGTHS.flatMap((minutes) => {
    const { paid, free, unpaid } = ofLength(sessions, minutes);
    return assign(paid, free.length, unpaid, true);
  });
}

// One card per length, for the band's page and admin.
export function freeCards(sessions: FreeInput[]): FreeCard[] {
  return FREE_LENGTHS.map((minutes) => {
    const { paid, free } = ofLength(sessions, minutes);
    return {
      minutes,
      paid: paid.length,
      toward: paid.length % PAID_PER_FREE,
      available: Math.max(0, Math.floor(paid.length / PAID_PER_FREE) - free.length),
      used: free.length,
    };
  });
}
