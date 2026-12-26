'use client';

import { useState } from 'react';
import { ADMIN_TYPE } from '@/components/admin/ui/styles';
import { shortDate } from '@/lib/catalogue';
import type { Bucket } from '@/lib/visits/range';

const plural = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
const dates = (b: Bucket) => (b.from === b.to ? shortDate(b.from) : `${shortDate(b.from)} – ${shortDate(b.to)}`);

// Visitors per day (or week), one bar each. The line above the bars reads out
// the bar under the pointer, or the busiest one. Arrow keys work too.
export function VisitorsChart({ buckets }: { buckets: Bucket[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const max = Math.max(1, ...buckets.map((b) => b.visitors));
  const busiest = buckets.reduce((best, b, i) => (b.visitors > buckets[best].visitors ? i : best), 0);
  const shown = buckets[picked ?? busiest];
  const mid = buckets[Math.floor(buckets.length / 2)];

  return (
    <figure>
      <p className={`${ADMIN_TYPE.body} mb-3`} aria-live="polite">
        <span className={ADMIN_TYPE.muted}>{picked === null ? 'Busiest: ' : ''}{dates(shown)}</span>{' '}
        <span className="font-bold">{plural(shown.visitors, 'visitor')}</span>
        <span className={ADMIN_TYPE.muted}> · {plural(shown.views, 'page view')}</span>
      </p>
      <div
        role="group"
        aria-label={`Visitors over time, ${dates(buckets[0])} to ${dates(buckets[buckets.length - 1])}. Use the arrow keys to read each bar.`}
        tabIndex={0}
        className={`border-surface-ink flex h-40 items-stretch gap-px border-b sm:gap-0.5 ${ADMIN_TYPE.focus}`}
        onMouseLeave={() => setPicked(null)}
        onBlur={() => setPicked(null)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          setPicked((p) => Math.min(buckets.length - 1, Math.max(0, p === null ? (step > 0 ? 0 : buckets.length - 1) : p + step)));
        }}
      >
        {buckets.map((b, i) => (
          <div
            key={b.from}
            className="flex min-w-0 flex-1 items-end"
            onMouseEnter={() => setPicked(i)}
            onClick={() => setPicked(i)}
          >
            <div
              className={`w-full ${i === picked ? 'bg-surface-ink' : 'bg-spectrum-violet'}`}
              style={{ height: `${(b.visitors / max) * 100}%`, minHeight: b.visitors ? 2 : 0 }}
            />
          </div>
        ))}
      </div>
      <figcaption className={`${ADMIN_TYPE.meta} mt-1 flex justify-between`}>
        <span>{shortDate(buckets[0].from)}</span>
        {buckets.length > 7 && <span>{shortDate(mid.from)}</span>}
        <span>{shortDate(buckets[buckets.length - 1].to)}</span>
      </figcaption>
    </figure>
  );
}
