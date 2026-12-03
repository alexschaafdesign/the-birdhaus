import Image from 'next/image';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { imageSource } from '@/lib/image-source';
import { ButtonArrow, buttonClassName } from './Button';

// Birdhaus DS primitive — Content / Next Show (Figma 224:10635). The hero for the
// next booked night. Chassis rule, top to bottom: marks → date/ID → title →
// lineup → data band → action → marks. Acts are listed headliner-first, as passed.
//
// Type follows the Figma text styles: date Data/Timecode 15, ID Data/Catalogue
// ID 16, title Header/2, set time Data/Set Time 20, band Display/3 (Header/1 on
// small screens; was Display/2, brought down 2026-12-03), data band Body/3 +
// Data/Spec 12. Set times / ID are accent-red, band names text-primary.
// Corner marks are 26×26 L's (size-6.5, 2px arms = 0.5) — the Chassis
// component — rotated per corner. The content overlaps the marks by 16 (-my-4),
// as in Figma. No hex or px literals here.
// Optional `flyer` (not in the Figma component) makes the flyer the hero: under
// the date/ID line it leads (left from md, first on phones), uncropped at its
// own aspect ratio in the show page's border + print shadow, linked to the
// action. The text beside it steps down (title Header/4, bands Header/3).
// Without a flyer the card is the Figma one.

export type NextShowAct = { name: string; time?: string | null };

export type NextShowProps = Omit<ComponentProps<'article'>, 'children' | 'title'> & {
  /** Display date, e.g. "FRI 04 SEP 2026". */
  date: string;
  /** ISO date for the <time> element. */
  dateTime?: string;
  catalogueId: string;
  /** The night's own title, e.g. "FRESH CUTS XI"; omit when it's just the lineup. */
  title?: string | null;
  acts: NextShowAct[];
  /** First data-band line, e.g. "DOORS 19:00 · ENTRY BY DONATION · ALL AGES". */
  details?: string;
  /** Spec line, e.g. "RECORDED LIVE — 18CH / 24-BIT / 48 kHz". */
  spec?: string;
  action?: { href: string; label: string };
  /** The show's flyer; omit (or null) and the card is text only. */
  flyer?: { src: string; alt: string } | null;
};

// Literal rotations so Tailwind's scanner generates each utility.
const CORNERS = {
  tl: '',
  tr: 'rotate-90',
  bl: '-rotate-90',
  br: 'rotate-180',
} as const;

// A billing written "Name (Band)", e.g. a solo set "Alex Schaaf (Yellow
// Ostrich)", sets like the flyer: the name large, the band small after it.
function splitBilling(name: string): { main: string; sub: string | null } {
  const m = name.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  return m ? { main: m[1], sub: m[2] } : { main: name, sub: null };
}

export function Mark({ corner }: { corner: keyof typeof CORNERS }) {
  return (
    <span aria-hidden className={`relative block size-6.5 shrink-0 ${CORNERS[corner]}`}>
      <span className="bg-surface-ink absolute top-0 left-0 h-0.5 w-full" />
      <span className="bg-surface-ink absolute top-0 left-0 h-full w-0.5" />
    </span>
  );
}

export function Flyer({ flyer, href }: { flyer: { src: string; alt: string }; href?: string }) {
  // Intrinsic size is nominal: h-auto keeps the flyer's own aspect ratio.
  // Padding right/bottom leaves room for the print shadow.
  const img = (
    <Image
      {...imageSource(flyer.src, 800)}
      alt={flyer.alt}
      width={384}
      height={512}
      sizes="(min-width: 1280px) 384px, (min-width: 768px) 320px, 448px"
      className="border-surface-ink shadow-print block h-auto w-full border-2"
    />
  );
  const box = 'block w-full max-w-md shrink-0 pr-2 pb-2 md:w-80 xl:w-96';
  return href ? (
    <Link
      href={href}
      tabIndex={-1}
      className={`${box} focus-visible:outline-accent-red focus-visible:outline-2`}
    >
      {img}
    </Link>
  ) : (
    <div className={box}>{img}</div>
  );
}

type TextProps = Pick<NextShowProps, 'title' | 'acts' | 'details' | 'spec' | 'action'> & {
  /** Beside a flyer: the flyer leads, so the type steps down. */
  compact?: boolean;
};

function Text({ title, acts, details, spec, action, compact = false }: TextProps) {
  const t = compact
    ? {
        title: 'text-header-4',
        time: 'text-body-3 font-bold',
        act: 'text-header-3 tracking-[-0.5px]',
        sub: 'text-body-3',
        list: 'gap-2.5',
      }
    : {
        title: 'text-header-2',
        time: 'text-data-set-time-20',
        act: 'text-header-1 sm:text-display-3 tracking-[-1px]',
        sub: 'text-body-2 sm:text-header-4',
        list: 'gap-4',
      };
  return (
    <div className={`flex min-w-0 flex-1 flex-col ${compact ? 'gap-5' : 'gap-6'}`}>
      {title && (
        <h3 className={`${t.title} text-accent-red leading-[1.1] font-bold break-words uppercase`}>
          {title}
        </h3>
      )}

      <ol className={`flex flex-col ${t.list}`}>
        {acts.map((act, i) => {
          const { main, sub } = splitBilling(act.name);
          return (
            <li key={`${act.name}-${i}`} className="flex flex-col gap-1">
              {act.time && (
                <span className={`${t.time} text-accent-red leading-[1.2]`}>{act.time}</span>
              )}
              <span className={`${t.act} text-text-primary leading-none break-words uppercase`}>
                {main}
                {sub && (
                  <span
                    className={`${t.sub} text-surface-ink/60 ml-3 inline-block tracking-[--spacing(0.25)] whitespace-nowrap`}
                  >
                    {sub}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {(details || spec) && (
        <div className="text-surface-ink flex flex-col">
          {details && <p className="text-body-3 leading-normal">{details}</p>}
          {spec && (
            <p className="text-data-spec-12 leading-[1.45] tracking-[--spacing(0.25)]">{spec}</p>
          )}
        </div>
      )}

      {action && (
        <Link href={action.href} className={`${buttonClassName()} w-40 self-start`}>
          {action.label}
          <ButtonArrow />
        </Link>
      )}
    </div>
  );
}

export function NextShow({
  date,
  dateTime,
  catalogueId,
  title,
  acts,
  details,
  spec,
  action,
  flyer,
  className = '',
  ...props
}: NextShowProps) {
  return (
    <article {...props} className={`flex w-full flex-col ${className}`}>
      <div className="flex justify-between">
        <Mark corner="tl" />
        <Mark corner="tr" />
      </div>

      <div className="relative -my-4 flex flex-col gap-6 px-3 pb-6">
        <div className="flex items-center justify-between gap-4 leading-[1.2] tracking-[--spacing(0.125)]">
          <time dateTime={dateTime} className="text-timecode text-text-primary">
            {date}
          </time>
          <span className="text-data-catalogue-id-16 text-accent-red font-bold">{catalogueId}</span>
        </div>

        {flyer ? (
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:gap-8">
            <Flyer flyer={flyer} href={action?.href} />
            <Text {...{ title, acts, details, spec, action }} compact />
          </div>
        ) : (
          <Text {...{ title, acts, details, spec, action }} />
        )}
      </div>

      <div className="flex justify-between">
        <Mark corner="bl" />
        <Mark corner="br" />
      </div>
    </article>
  );
}

export default NextShow;
