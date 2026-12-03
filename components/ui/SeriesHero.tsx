import Link from 'next/link';
import type { ComponentProps } from 'react';
import { ButtonArrow, buttonClassName } from './Button';
import { Flyer, Mark } from './NextShow';

// The home page hero when a series is featured (lib/home.ts): Winter Shindig
// and the like. Built on NextShow's chassis (corner marks, date line, flyer
// beside the text) so it can stand in for it. There's no Figma component yet.
// Top to bottom: the series' date range and night count, then the name,
// tagline and its nights, one link each, with the next show tagged NEXT. Past
// nights stay listed but faded, so the run reads as a whole.

export type SeriesHeroNight = {
  key: string;
  href: string;
  /** "NIGHT 2". */
  number: string;
  /** Display date, e.g. "FRI 09 JAN". */
  date: string;
  lineup: string;
  past?: boolean;
  /** The site's next show: tagged NEXT. */
  next?: boolean;
};

export type SeriesHeroProps = Omit<ComponentProps<'article'>, 'children'> & {
  /** Display range, e.g. "JAN 09 – FEB 27 2027". */
  dates: string;
  /** Right of the date line, e.g. "SERIES · 4 NIGHTS". */
  spec: string;
  name: string;
  tagline?: string | null;
  nights: SeriesHeroNight[];
  action?: { href: string; label: string };
  flyer?: { src: string; alt: string } | null;
};

function Night({ night, compact }: { night: SeriesHeroNight; compact: boolean }) {
  return (
    <li>
      <Link
        href={night.href}
        className={
          'border-surface-ink/20 ui-hover:bg-surface-paper-shade flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t py-2.5 transition-colors ' +
          'focus-visible:outline-accent-red focus-visible:outline-2 focus-visible:-outline-offset-2 ' +
          (night.past ? 'opacity-50' : '')
        }
      >
        <span className="text-data-caption-13-bold text-accent-red w-20 shrink-0 font-bold tracking-[--spacing(0.375)]">
          {night.number}
        </span>
        <span className="text-ui-nav-item-14 w-24 shrink-0 tracking-[--spacing(0.25)] whitespace-nowrap">
          {night.date}
        </span>
        <span
          className={`${compact ? 'text-ui-nav-item-14' : 'text-body-2 font-bold'} min-w-0 flex-1 basis-48 leading-[1.3] tracking-[--spacing(0.25)] uppercase`}
        >
          {night.lineup}
        </span>
        {night.next && (
          <span className="text-data-caption-13-bold bg-accent-red text-surface-paper shrink-0 px-1.5 font-bold tracking-[--spacing(0.375)]">
            NEXT SHOW
          </span>
        )}
      </Link>
    </li>
  );
}

function Text({
  name,
  tagline,
  nights,
  action,
  compact,
}: Pick<SeriesHeroProps, 'name' | 'tagline' | 'nights' | 'action'> & { compact: boolean }) {
  return (
    <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'gap-5' : 'gap-6'}`}>
      <h3
        className={`${compact ? 'text-header-2' : 'text-header-1 sm:text-display-3'} text-accent-red leading-none font-bold tracking-[-1px] break-words uppercase`}
      >
        {name}
      </h3>
      {tagline && (
        <p className={`${compact ? 'text-body-2' : 'text-header-4'} max-w-3xl leading-[1.2] uppercase`}>{tagline}</p>
      )}

      {nights.length > 0 && (
        <ol className="border-surface-ink/20 flex flex-col border-b">
          {nights.map((night) => (
            <Night key={night.key} night={night} compact={compact} />
          ))}
        </ol>
      )}

      {action && (
        <Link href={action.href} className={`${buttonClassName()} w-fit min-w-40 self-start`}>
          {action.label}
          <ButtonArrow />
        </Link>
      )}
    </div>
  );
}

export function SeriesHero({
  dates,
  spec,
  name,
  tagline,
  nights,
  action,
  flyer,
  className = '',
  ...props
}: SeriesHeroProps) {
  return (
    <article {...props} className={`flex w-full flex-col ${className}`}>
      <div className="flex justify-between">
        <Mark corner="tl" />
        <Mark corner="tr" />
      </div>

      <div className="relative -my-4 flex flex-col gap-6 px-3 pb-6">
        <div className="flex items-center justify-between gap-4 leading-[1.2] tracking-[--spacing(0.125)]">
          <span className="text-timecode text-text-primary">{dates}</span>
          <span className="text-data-catalogue-id-16 text-accent-red font-bold">{spec}</span>
        </div>

        {flyer ? (
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:gap-8">
            <Flyer flyer={flyer} href={action?.href} />
            <Text {...{ name, tagline, nights, action }} compact />
          </div>
        ) : (
          <Text {...{ name, tagline, nights, action }} compact={false} />
        )}
      </div>

      <div className="flex justify-between">
        <Mark corner="bl" />
        <Mark corner="br" />
      </div>
    </article>
  );
}

export default SeriesHero;
