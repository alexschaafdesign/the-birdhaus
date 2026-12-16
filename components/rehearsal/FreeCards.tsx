import { PAID_PER_FREE, type FreeCard } from '@/lib/rehearsal/free-sessions';

// The band's count toward a free session, one per length: a box per paid
// session and what it's earned. On the band's booking page and the admin band
// page, so both read the same thing.

const name = (minutes: number) => `${minutes / 60}-hour`;

function status(c: FreeCard): string {
  if (c.available > 0) {
    return `${c.available} free ${name(c.minutes)} session${c.available === 1 ? '' : 's'} earned. It goes on the next booking.`;
  }
  const left = PAID_PER_FREE - c.toward;
  return `${left} more paid ${name(c.minutes)} session${left === 1 ? '' : 's'} to a free one.`;
}

export default function FreeCards({ cards }: { cards: FreeCard[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {cards.map((c) => {
        // With a free one waiting, its three boxes stay full.
        const filled = c.available > 0 ? PAID_PER_FREE : c.toward;
        return (
          <li key={c.minutes} className="border-surface-ink text-body-3 flex flex-col gap-2 border px-4 py-3">
            <span className="text-data-overline-11 font-bold tracking-[--spacing(0.25)] uppercase">{name(c.minutes)} sessions</span>
            <span role="img" aria-label={`${filled} of ${PAID_PER_FREE} paid`} className="flex items-center gap-1.5">
              {Array.from({ length: PAID_PER_FREE }, (_, i) => (
                <span key={i} className={`border-surface-ink size-5 border ${i < filled ? 'bg-surface-ink' : ''}`} />
              ))}
              <span
                className={`text-data-overline-11 flex h-5 items-center border px-1.5 font-bold uppercase ${
                  c.available > 0 ? 'bg-accent-red border-accent-red text-surface-paper' : 'border-surface-ink border-dashed'
                }`}
              >
                Free
              </span>
            </span>
            <span className={c.available > 0 ? 'font-bold' : ''}>{status(c)}</span>
            {c.used > 0 && (
              <span className="text-data-caption-13 opacity-70">
                {c.used} free session{c.used === 1 ? '' : 's'} booked or used so far.
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
