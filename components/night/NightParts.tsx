import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { broadcastDate, to12h } from '@/lib/catalogue';
import type { Night } from '@/lib/archive';
import { imageSource } from '@/lib/image-source';
import { NavLink } from '@/components/ui/NavLink';
import { ButtonArrow, buttonClassName } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SeriesTick } from '@/components/ui/SeriesTick';

// The pieces of /shows/[id] (app/shows/[id]/page.tsx). The header is the same
// in every state — ID, date, lineup — which is what makes a night read as one
// page from announcement through archive; everything under it depends on the
// state (lib/nights.ts).

export function NightHeader({
  id,
  tick,
  tag,
  date,
  lineup,
  back,
  flag,
  belowDate,
}: {
  id: string;
  tick: 'bh' | 'fc';
  /** "FC 010" on Fresh Cuts nights. */
  tag?: string | null;
  date: string;
  lineup: string;
  back: { href: string; label: string };
  /** Admin-only marker, e.g. "UNANNOUNCED". */
  flag?: string | null;
  /** Shown right under the date, e.g. an upcoming night's door / music times. */
  belowDate?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4">
      <NavLink href={back.href} className="w-fit">
        ← {back.label}
      </NavLink>
      <div className="flex flex-col gap-2">
        <h1 className="flex flex-wrap items-center gap-2.5">
          <SeriesTick series={tick} />
          <span className="text-header-1 text-accent-red leading-none font-bold">{id}</span>
          {tag && <span className="text-header-3 leading-none">· {tag}</span>}
          {flag && (
            <span className="border-surface-ink text-data-overline-11 border-2 px-2 py-0.5 font-bold tracking-[--spacing(0.625)]">
              {flag}
            </span>
          )}
        </h1>
        <p className="text-timecode leading-[1.2] tracking-[--spacing(0.125)]">
          <time dateTime={date}>{broadcastDate(date)}</time>
        </p>
        {belowDate}
      </div>
      {lineup && <p className="text-header-3 max-w-4xl leading-[1.15] uppercase">{lineup}</p>}
    </header>
  );
}

export type LineupAct = {
  name: string;
  slug?: string;
  /** Raw stored set start ("8:30pm"); shown as "8:30PM". */
  setStart?: string;
  bio?: string;
  /** Band photo URL (bands.photo). */
  photo?: string;
};

// The bill: band photos, set times, names. `big` is the Tonight treatment.
// The photo and time columns only take up room when some act has one; beside
// photos, a phone stacks the time over the name.
export function Lineup({ acts, big = false }: { acts: LineupAct[]; big?: boolean }) {
  if (acts.length === 0) return null;
  const hasPhotos = acts.some((a) => a.photo);
  const hasTimes = acts.some((a) => to12h(a.setStart));
  return (
    <ol className="flex flex-col">
      {acts.map((act, i) => {
        const time = to12h(act.setStart);
        const name = act.slug ? (
          <Link
            href={`/bands/${act.slug}`}
            className="ui-hover:text-accent-red focus-visible:outline-accent-red focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {act.name}
          </Link>
        ) : (
          act.name
        );
        return (
          <li
            key={`${act.name}-${i}`}
            className="border-surface-ink/30 flex items-start gap-4 border-t py-4 first:border-t-0"
          >
            {hasPhotos && (
              <div
                className={`relative w-20 shrink-0 overflow-hidden sm:w-28 ${act.photo ? 'border-surface-ink aspect-square border' : ''}`}
              >
                {act.photo && (
                  // Decorative: the name is right beside it.
                  <Image
                    {...imageSource(act.photo, 320)}
                    alt=""
                    fill
                    sizes="(max-width: 640px) 80px, 112px"
                    className="object-cover"
                  />
                )}
              </div>
            )}
            <div
              className={`flex min-w-0 flex-1 gap-x-4 gap-y-1 ${hasPhotos ? 'flex-col sm:flex-row sm:items-baseline' : 'items-baseline'}`}
            >
              {hasTimes && (
                <span
                  className={`${big ? 'text-data-set-time-20 w-16' : 'text-timecode w-14'} text-accent-red shrink-0 tabular-nums`}
                >
                  {time}
                </span>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span
                  className={`${big ? 'text-display-2 leading-[0.9]' : 'text-header-4 leading-[1.2]'} break-words uppercase`}
                >
                  {name}
                </span>
                {act.bio && !big && (
                  <p className="text-body-3 line-clamp-3 max-w-3xl leading-normal whitespace-pre-line opacity-80">
                    {act.bio}
                  </p>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// "DOORS 19:00 · MUSIC 20:00" — only the parts that are known.
export function DoorDetails({ doorsTime, showTime }: { doorsTime?: string; showTime?: string }) {
  const parts = [
    doorsTime && `DOORS ${to12h(doorsTime)}`,
    showTime && `MUSIC ${to12h(showTime)}`,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <p className="text-data-caption-13-bold text-accent-red leading-[1.4] font-bold tracking-[--spacing(0.375)]">
      {parts.join(' · ')}
    </p>
  );
}

export function Panel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="border-surface-ink flex flex-col gap-3 border-2 p-4 sm:p-6">
      <SectionHeader label={label} rule="none" />
      {children}
    </section>
  );
}

// At the ticket cap: takes the place of the RSVP form and the donation tiers.
export function SoldOutPanel() {
  return (
    <section className="border-surface-ink flex flex-col gap-3 border-2 p-4 sm:p-6">
      <h2 className="text-display-2 text-accent-red leading-none font-bold uppercase">Sold out</h2>
      <p className="text-body-1 leading-normal">
        We are at capacity for this event - if you didn&apos;t already get an advance ticket then we are
        unfortunately full. Thanks!
      </p>
    </section>
  );
}

// Cancelled / postponed: takes the place of tickets and RSVP.
export function StatusNotice({
  status,
  newDate,
  ticketsClosed = false,
}: {
  status: 'cancelled' | 'postponed';
  /** The replacement show, when it's public; `tickets` when it sells them. */
  newDate?: { id: string; date: string; tickets: boolean } | null;
  /** Landed here from /checkout, which refuses these shows (?tickets=closed). */
  ticketsClosed?: boolean;
}) {
  return (
    <section
      role="status"
      className="bg-surface-ink text-surface-paper -mx-4 flex flex-col gap-4 px-4 py-8 sm:-mx-8 sm:px-8"
    >
      <p className="text-data-overline-11 text-accent-brick font-bold tracking-[--spacing(0.625)] uppercase">
        {status === 'cancelled' ? 'Cancelled' : 'Postponed'}
      </p>
      <p className="text-header-3 max-w-3xl leading-[1.15] uppercase">
        {status === 'cancelled'
          ? 'This show is cancelled.'
          : newDate
            ? `This show moved to ${broadcastDate(newDate.date)}.`
            : 'This show is postponed. New date to be announced.'}
      </p>
      {ticketsClosed && (
        <p className="text-body-3 font-bold">Online donations for this date are closed.</p>
      )}
      <p className="text-body-3 max-w-2xl leading-normal opacity-80">
        Donated online? We&apos;ll be in touch. Questions:{' '}
        <Link href="/contact" className="underline">
          contact us
        </Link>
        .
      </p>
      {status === 'postponed' && newDate && (
        <div className="flex flex-wrap gap-3">
          <Link
            href={`/shows/${newDate.id}`}
            className={`${buttonClassName('primary-on-ink')} w-fit`}
          >
            {newDate.id}
            <ButtonArrow />
          </Link>
          {newDate.tickets && (
            <Link
              href={`/shows/${newDate.id}/tickets`}
              className={`${buttonClassName('secondary-on-ink')} w-fit`}
            >
              Donate for the new date
              <ButtonArrow />
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function Credit({ label, value }: { label: string; value?: ReactNode }) {
  if (!value) return null;
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-data-overline-11 text-accent-red font-bold tracking-[--spacing(0.625)] uppercase">
        {label}
      </dt>
      <dd className="text-body-3 leading-normal">{value}</dd>
    </div>
  );
}

// Photographer names, each linked to their /photos page when they have one.
// On an ink band the hover red is accent-brick, the one that reads there.
export function PhotoCredits({
  names,
  links,
  ground = 'paper',
}: {
  names: string[];
  links?: Record<string, string>;
  ground?: 'paper' | 'ink';
}) {
  const accent =
    ground === 'ink'
      ? 'ui-hover:text-accent-brick focus-visible:outline-accent-brick'
      : 'ui-hover:text-accent-red focus-visible:outline-accent-red';
  return names.map((name, i) => (
    <span key={name}>
      {i > 0 && ', '}
      {links?.[name] ? (
        <Link
          href={links[name]}
          className={`${accent} underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2`}
        >
          {name}
        </Link>
      ) : (
        name
      )}
    </span>
  ));
}

// Credits + releases, on paper. Renders nothing when nothing is known.
export function NightCredits({ night }: { night: Night }) {
  const { credits } = night;
  if (!(credits.sound || credits.cameras || credits.channels || credits.photos || night.releases?.length)) {
    return null;
  }
  return (
    <section className="flex flex-col gap-6">
      <SectionHeader label="Credits" />
      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
        <Credit label="Sound" value={credits.sound} />
        <Credit label="Camera ops" value={credits.cameras?.join(', ')} />
        <Credit label="Recorded" value={credits.channels ? `${credits.channels} channels` : undefined} />
        <Credit label="Photos" value={credits.photos && <PhotoCredits names={credits.photos} links={credits.photoLinks} />} />
      </dl>
      {night.releases?.length ? (
        <ul className="flex flex-col gap-2">
          {night.releases.map((r) => (
            <li key={r.id}>
              <a
                href={r.url}
                className="text-ui-nav-item-14 ui-hover:text-accent-red focus-visible:outline-accent-red flex items-center gap-2.5 leading-[1.3] tracking-[--spacing(0.25)] uppercase focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <SeriesTick series={r.id.startsWith('BHR') ? 'tape' : 'video'} />
                <span className="text-data-caption-13-bold text-accent-red font-bold">{r.id}</span>
                <span className="min-w-0 truncate">{r.title}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

// "3 SETS · 2 CAMERAS · 18 CH · 40 PHOTOS" — what the archived night holds.
export function countLine(night: Night, photos: number): string {
  const sets = night.sets.length;
  // Camera count is its own fact (a locked-off camera has no operator); fall
  // back to the number of credited operators when it isn't recorded.
  const cameras = night.credits.cameraCount ?? night.credits.cameras?.length ?? 0;
  return [
    sets > 0 && `${sets} ${sets === 1 ? 'SET' : 'SETS'}`,
    cameras > 0 && `${cameras} ${cameras === 1 ? 'CAMERA' : 'CAMERAS'}`,
    night.credits.channels && `${night.credits.channels} CH`,
    photos > 0 && `${photos} PHOTOS`,
  ]
    .filter(Boolean)
    .join(' · ');
}

// Older / newer archive nights.
export function PrevNext({ prev, next }: { prev: Night | null; next: Night | null }) {
  return (
    <nav aria-label="Other nights" className="border-surface-ink flex justify-between gap-4 border-t-2 pt-4">
      {prev ? (
        <NavLink href={`/shows/${prev.id}`} className="flex items-center gap-2" aria-label={`Older night, ${prev.id}`}>
          <span className="inline-flex rotate-180">
            <ButtonArrow size="s" />
          </span>
          {prev.id}
        </NavLink>
      ) : (
        <span />
      )}
      {next && (
        <NavLink href={`/shows/${next.id}`} className="flex items-center gap-2" aria-label={`Newer night, ${next.id}`}>
          {next.id}
          <ButtonArrow size="s" />
        </NavLink>
      )}
    </nav>
  );
}

// The show's own write-up (description + markdown body), any state.
export function NightNotes({ description, html }: { description?: string; html?: string }) {
  if (!description && !html) return null;
  return (
    <section className="flex max-w-3xl flex-col gap-4">
      {description && <p className="text-body-2 leading-normal whitespace-pre-line">{description}</p>}
      {html && (
        <div
          className="text-body-3 leading-normal [&_a]:underline [&_p]:mb-3"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
    </section>
  );
}

type SeriesStripItem = {
  name: string;
  slug: string;
  number: number;
  total: number;
  prev: { catalogueId: string; number: number } | null;
  next: { catalogueId: string; number: number } | null;
};

// "PART OF WINTER SHINDIG · NIGHT 2 OF 4", linking to the series page, with
// the series' previous / next nights: one line per series the night is in
// (Winter Shindig and Fresh Cuts, say). Any state, under the header.
export function SeriesStrip({ series }: { series: SeriesStripItem[] }) {
  if (series.length === 0) return null;
  return (
    <div className="border-surface-ink divide-surface-ink -mt-4 flex flex-col divide-y border-y-2">
      {series.map((s) => (
        <nav
          key={s.slug}
          aria-label={`${s.name} series`}
          className="text-ui-nav-item-14 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 leading-[1.3] tracking-[--spacing(0.25)] uppercase"
        >
          <p>
            Part of{' '}
            <Link href={`/series/${s.slug}`} className="ui-hover:text-accent-red font-bold underline underline-offset-4">
              {s.name}
            </Link>
            {s.number > 0 && (
              <span>
                {' '}
                · Night {s.number}
                {s.total > 1 ? ` of ${s.total}` : ''}
              </span>
            )}
          </p>
          {(s.prev || s.next) && (
            <span className="flex gap-6">
              {s.prev && (
                <NavLink href={`/shows/${s.prev.catalogueId}`} className="flex items-center gap-2">
                  <span className="inline-flex rotate-180">
                    <ButtonArrow size="s" />
                  </span>
                  Night {s.prev.number}
                </NavLink>
              )}
              {s.next && (
                <NavLink href={`/shows/${s.next.catalogueId}`} className="flex items-center gap-2">
                  Night {s.next.number}
                  <ButtonArrow size="s" />
                </NavLink>
              )}
            </span>
          )}
        </nav>
      ))}
    </div>
  );
}
