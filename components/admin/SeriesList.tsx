'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FORM } from '@/components/night/form';
import type { SeriesListItem } from '@/lib/series';
import { PageHeader, ADMIN_TYPE, buttonClassName } from './ui';

function dateRange(first: string | null, last: string | null): string | null {
  if (!first || !last) return null;
  return first === last ? first : `${first} – ${last}`;
}

export default function SeriesList({ initialSeries }: { initialSeries: SeriesListItem[] }) {
  const [series, setSeries] = useState<SeriesListItem[]>(initialSeries);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleDelete(item: SeriesListItem) {
    const nights = item.showCount === 1 ? '1 show stays' : `${item.showCount} shows stay`;
    if (!confirm(`Delete the series "${item.name}"? Its ${nights}, just no longer grouped.`)) return;
    const prev = series;
    setSeries((list) => list.filter((s) => s.id !== item.id));
    try {
      const res = await fetch(`/api/admin/series/${item.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error);
      }
    } catch (err) {
      setSeries(prev);
      setErrorMessage(err instanceof Error && err.message ? err.message : 'Failed to delete — try again.');
    }
  }

  return (
    <div>
      <PageHeader
        overline="Shows"
        title="Series"
        actions={
          <Link href="/admin/series/new" className={buttonClassName('primary', 's')}>
            + New series
          </Link>
        }
      />

      {errorMessage && (
        <div role="alert" className={`${FORM.error} mb-4 flex items-center justify-between gap-3`}>
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} className={ADMIN_TYPE.link}>
            Dismiss
          </button>
        </div>
      )}

      <p className={`${ADMIN_TYPE.meta} mb-3`}>
        A series groups separate shows, like the nights of Winter Shindig. Each night keeps its own lineup and
        tickets; add a show to a series from its Overview tab.
      </p>

      <div className="space-y-2">
        {series.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-4 border border-surface-ink bg-surface-paper hover:bg-surface-paper-shade px-4 py-3"
          >
            <div className="min-w-0 flex-1 flex items-center gap-3">
              <span className="font-bold truncate">{item.name}</span>
              <span className="text-data-caption-13 px-2 py-0.5 border border-surface-ink text-surface-ink/60 flex-shrink-0">
                {item.showCount} show{item.showCount === 1 ? '' : 's'}
              </span>
              {dateRange(item.firstDate, item.lastDate) && (
                <span className="text-data-caption-13 text-surface-ink/60 tabular-nums truncate hidden sm:inline">
                  {dateRange(item.firstDate, item.lastDate)}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 flex-shrink-0 text-body-3">
              <Link href={`/admin/series/${item.id}`} className={ADMIN_TYPE.link}>
                Edit
              </Link>
              <button
                onClick={() => handleDelete(item)}
                className="text-accent-red cursor-pointer underline-offset-4 hover:underline"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
        {series.length === 0 && (
          <p className="text-surface-ink/60 text-body-3 py-8 text-center">No series yet.</p>
        )}
      </div>
    </div>
  );
}
