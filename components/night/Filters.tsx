import Link from 'next/link';
import { buttonClassName } from '@/components/ui/Button';
import { SeriesTick } from '@/components/ui/SeriesTick';
import type { MediaFilter, SeriesFilter } from '@/lib/archive';

// Year, video/photos and series filters for the archive. Links styled as DS Buttons; the page
// filters from searchParams. scroll={false} makes picking one a soft
// navigation that keeps the scroll position (without JS they're plain links).
// Each link carries the other filters (and ?sample) so choosing one keeps the
// rest. A null value means "all". How many nights are showing starts over.

const SERIES: Array<{ value: SeriesFilter; label: string; tick: 'bh' | 'fc' }> = [
  { value: 'bh', label: 'BH', tick: 'bh' },
  { value: 'fc', label: 'FC', tick: 'fc' },
];

const MEDIA: Array<{ value: MediaFilter; label: string }> = [
  { value: 'video', label: 'VIDEO' },
  { value: 'photos', label: 'PHOTOS' },
];

export type ArchiveView = {
  year: string | null;
  media: MediaFilter | null;
  series: SeriesFilter | null;
  sample: boolean;
};

export function filterHref({ year, media, series, sample }: ArchiveView, nights?: number): string {
  const params = [
    year && `year=${year}`,
    media && `media=${media}`,
    series && `series=${series}`,
    nights && `nights=${nights}`,
    sample && 'sample',
  ].filter(Boolean);
  return params.length ? `/archive?${params.join('&')}` : '/archive';
}

function Option({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? 'true' : undefined}
      className={buttonClassName(active ? 'primary' : 'secondary', 's')}
    >
      {children}
    </Link>
  );
}

export function Filters({ years, view }: { years: string[]; view: ArchiveView }) {
  const { year, media, series } = view;
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:gap-x-8">
      <div role="group" aria-label="Filter by year" className="flex flex-wrap gap-2">
        <Option href={filterHref({ ...view, year: null })} active={year === null}>
          ALL YEARS
        </Option>
        {years.map((y) => (
          <Option key={y} href={filterHref({ ...view, year: y })} active={year === y}>
            {y}
          </Option>
        ))}
      </div>
      <div role="group" aria-label="Filter by what was recorded" className="flex flex-wrap gap-2">
        <Option href={filterHref({ ...view, media: null })} active={media === null}>
          EVERYTHING
        </Option>
        {MEDIA.map((m) => (
          <Option key={m.value} href={filterHref({ ...view, media: m.value })} active={media === m.value}>
            {m.label}
          </Option>
        ))}
      </div>
      <div role="group" aria-label="Filter by series" className="flex flex-wrap gap-2">
        <Option href={filterHref({ ...view, series: null })} active={series === null}>
          ALL SERIES
        </Option>
        {SERIES.map((s) => (
          <Option key={s.value} href={filterHref({ ...view, series: s.value })} active={series === s.value}>
            <SeriesTick series={s.tick} />
            {s.label}
          </Option>
        ))}
      </div>
    </div>
  );
}
