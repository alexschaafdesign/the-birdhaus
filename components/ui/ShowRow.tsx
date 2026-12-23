import Image from 'next/image';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { imageSource } from '@/lib/image-source';
import { ButtonArrow } from './Button';
import { SeriesTick, type Series } from './SeriesTick';

// Birdhaus DS primitive — Content / Show Row (Figma 223:9522). One row of the
// upcoming/archive table: ID · date · lineup · arrow, the whole row one link.
// ID is the registry string (BH-YYMMDD, SAD-###…) in Data/Caption 13 Bold,
// accent-red; date + lineup are UI/Nav Item 14. Date may be a range
// ("SEP 16 – SEP 25"). Series tick is optional and sits before the ID.
// Column widths are the Figma ones on the spacing scale (ID w-28 = 112 with a
// 10 gap to the tick, date w-40 = 160); below sm the date column hugs its text. Hover is surface-paper-shade,
// the DS "hover rows on paper" token. No hex or px literals here.
// Optional `meta` is a quiet trailing note (the archive's "3 sets · video ·
// photos"), its own column from md. A meta row wraps below md: ID · date ·
// arrow on the first line, then the full lineup and the note under it.
// Optional `thumb` (not in the Figma component; the home page's Upcoming uses
// it): a 3:4 flyer thumbnail leading the row. Pass null for a show without a
// flyer to keep the column, as an empty outlined tile; leave it out (the
// archive) and there's no column. Decorative: the lineup names the show.
// Optional `soldOut` puts a solid red SOLD OUT tag ahead of the lineup, where
// truncation can't cut it off; the row wraps below md like a meta row.

export type ShowRowProps = Omit<ComponentProps<typeof Link>, 'children'> & {
  catalogueId: string;
  date: string;
  lineup: string;
  series?: Series;
  meta?: string;
  thumb?: string | null;
  soldOut?: boolean;
};

function Thumb({ src }: { src: string | null }) {
  const box = 'relative aspect-[3/4] w-10 shrink-0 overflow-hidden';
  if (!src) return <span aria-hidden className={`${box} border-surface-ink/20 border`} />;
  return (
    <span aria-hidden className={`${box} border-surface-ink border`}>
      <Image {...imageSource(src, 96)} alt="" fill sizes="40px" className="object-cover" />
    </span>
  );
}

export function ShowRow({
  catalogueId,
  date,
  lineup,
  series,
  meta,
  thumb,
  soldOut = false,
  className = '',
  ...props
}: ShowRowProps) {
  const wraps = Boolean(meta) || soldOut;
  return (
    <Link
      {...props}
      className={
        'text-text-primary ui-hover:bg-surface-paper-shade flex min-h-10 w-full items-center gap-4 py-3 transition-colors ' +
        (wraps ? 'flex-wrap gap-y-1.5 md:flex-nowrap ' : '') +
        'focus-visible:outline-accent-red focus-visible:outline-2 focus-visible:-outline-offset-2 ' +
        className
      }
    >
      {thumb !== undefined && <Thumb src={thumb} />}
      <span className="flex w-28 shrink-0 items-center gap-2.5">
        {series && <SeriesTick series={series} />}
        <span className="text-data-caption-13-bold text-accent-red truncate font-bold leading-[1.4] tracking-[--spacing(0.375)]">
          {catalogueId}
        </span>
      </span>
      <span className="text-ui-nav-item-14 shrink-0 leading-[1.3] tracking-[--spacing(0.25)] whitespace-nowrap sm:w-40">
        {date}
      </span>
      {wraps ? (
        <span className="order-last flex min-w-0 basis-full flex-col gap-1 md:order-none md:flex-1 md:basis-auto md:flex-row md:items-center md:gap-4">
          <span className="flex min-w-0 flex-col items-start gap-1.5 md:flex-1 md:flex-row md:items-center md:gap-3">
            {soldOut && (
              <span className="bg-accent-red text-surface-paper text-data-caption-13-bold shrink-0 px-2 py-0.5 leading-[1.4] font-bold tracking-[--spacing(0.375)] whitespace-nowrap uppercase">
                Sold out
              </span>
            )}
            <span className="text-ui-nav-item-14 min-w-0 leading-[1.3] tracking-[--spacing(0.25)] uppercase md:flex-1 md:truncate">
              {lineup}
            </span>
          </span>
          {meta && (
            <span className="text-data-spec-12 text-text-primary/60 truncate leading-[1.45] tracking-[--spacing(0.25)] md:w-80 md:shrink-0">
              {meta}
            </span>
          )}
        </span>
      ) : (
        <span className="text-ui-nav-item-14 min-w-0 flex-1 truncate leading-[1.3] tracking-[--spacing(0.25)] uppercase">
          {lineup}
        </span>
      )}
      {wraps ? (
        <span className="ml-auto flex md:ml-0">
          <ButtonArrow />
        </span>
      ) : (
        <ButtonArrow />
      )}
    </Link>
  );
}

export default ShowRow;
