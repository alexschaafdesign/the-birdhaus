import type { Metadata } from 'next';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { getAllShows, getNightDateCentral, getSoldOutShowIds } from '@/lib/shows';
import { getOpenDates } from '@/lib/available-dates';
import { isAdminSession } from '@/lib/admin-session';
import { isStaging } from '@/lib/staging';
import type { Show } from '@/lib/shows';
import {
  bandNames,
  billedName,
  broadcastDate,
  isFreshCuts,
  listName,
  namedTitle,
  shortDate,
  to12h,
  to24h,
} from '@/lib/catalogue';
import { RailHeader } from '@/components/ui/RailHeader';
import { NAV, TAGLINE } from '@/components/night/nav';
import { SiteFooter } from '@/components/night/SiteFrame';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { NextShow, type NextShowAct } from '@/components/ui/NextShow';
import { SeriesHero } from '@/components/ui/SeriesHero';
import { ButtonArrow, buttonClassName } from '@/components/ui/Button';
import { getHomeBlocks, resolveHero, type HeroPick } from '@/lib/home';
import { ShowRow } from '@/components/ui/ShowRow';
import { RecordingCard } from '@/components/ui/RecordingCard';
import { DiscoBall } from '@/components/ui/DiscoBall';
import {
  SAMPLE_NEXT,
  SAMPLE_RECORDINGS,
  SAMPLE_ROWS,
  SAMPLE_STATS,
} from '@/components/night/home-sample';

// The home page (2027), composed from the DS primitives in components/ui —
// Figma THE BIRDHAUS, "Home / Desktop 1440 — components" (235:8286). It
// replaced the old home, /upcoming and /shows (both 308 here). Admins can also
// get a preview of what the public can't see: unannounced upcoming shows and
// open dates, each linking into admin. On the live site it's off unless asked
// for with ?preview, so the page looks as the public sees it; on dev and
// staging it's always on. ?sample swaps in the mockup's placeholder
// content (components/night/home-sample.ts) to check the layout against Figma.

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

// Upcoming/past split per request, so it follows the clock, not the deploy.
export const dynamic = 'force-dynamic';

const RECORDING_COUNT = 5;

// Headliner-first: when set times exist the latest set leads; otherwise the
// stored order stands (we can't infer a headliner from it).
function actsFor(show: Show): NextShowAct[] {
  if (show.bands.every((b) => typeof b === 'string')) {
    return bandNames(show).map((name) => ({ name }));
  }
  const bands = show.bands.map((b) =>
    typeof b === 'string' ? { name: b, setStart: undefined } : { name: billedName(b), setStart: b.setStart }
  );
  if (!bands.some((b) => b.setStart)) return bands.map((b) => ({ name: b.name }));
  // Sorted on the 24-hour time; shown as "9:30PM".
  return bands
    .map((b) => ({ name: b.name, sortKey: to24h(b.setStart) ?? '', time: to12h(b.setStart) }))
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .map(({ name, time }) => ({ name, time }));
}

const details = (doors: string) => `DOORS ${doors} · ENTRY BY DONATION · ALL AGES`;

// The big block: the next show unless something is featured (lib/home.ts).
type Hero =
  | { kind: 'next'; label: string; card: ComponentProps<typeof NextShow> | null }
  | { kind: 'show'; label: string; card: ComponentProps<typeof NextShow> }
  | { kind: 'series'; label: string; card: ComponentProps<typeof SeriesHero> };

type Model = {
  stats: { bands: number; sets: number } | null;
  hero: Hero;
  /** The next show, highlighted under a featured hero that doesn't include it. */
  nextRow: ComponentProps<typeof ShowRow> | null;
  rows: Array<ComponentProps<typeof ShowRow> & { key: string }>;
  recordings: Array<ComponentProps<typeof RecordingCard> & { key: string }>;
  /** Admin only: unannounced upcoming shows and open dates, as rows. */
  preview: Array<ComponentProps<typeof ShowRow> & { key: string }> | null;
};

const SAMPLE: Model = {
  stats: SAMPLE_STATS,
  hero: {
    kind: 'next',
    label: 'Next show',
    card: {
      ...SAMPLE_NEXT,
      details: details(SAMPLE_NEXT.doors),
      action: { href: '#', label: 'RSVP' },
    },
  },
  nextRow: null,
  rows: SAMPLE_ROWS.map((r) => ({ ...r, href: '#', series: 'bh', thumb: null })),
  recordings: SAMPLE_RECORDINGS.map((r) => ({ ...r, href: '#' })),
  preview: null,
};

// "WINTER SHINDIG · NIGHT 2 / FRESH CUTS · NIGHT 11" for a night in a
// series, else undefined.
const seriesLabel = (show: Show) =>
  show.series
    .map((m) => [m.name.toUpperCase(), m.nightNumber != null ? `NIGHT ${m.nightNumber}` : null].filter(Boolean).join(' · '))
    .join(' / ') || undefined;

function showCard(show: Show, soldOut: boolean): ComponentProps<typeof NextShow> {
  return {
    date: broadcastDate(show.date),
    dateTime: show.date,
    catalogueId: show.catalogueId,
    title: namedTitle(show),
    acts: actsFor(show),
    details: (soldOut ? 'SOLD OUT · ' : '') + details(to12h(show.doorsTime) ?? '7PM'),
    spec: seriesLabel(show),
    action: { href: `/shows/${show.catalogueId}`, label: soldOut ? 'Details' : 'RSVP' },
    flyer: show.flyer ? { src: show.flyer, alt: `${show.title} flyer` } : null,
  };
}

function showRow(show: Show, soldOut: boolean): ComponentProps<typeof ShowRow> {
  return {
    href: `/shows/${show.catalogueId}`,
    catalogueId: show.catalogueId,
    date: shortDate(show.date),
    lineup: listName(show),
    series: isFreshCuts(show) ? 'fc' : 'bh',
    meta: seriesLabel(show),
    thumb: show.flyer ?? null,
    soldOut,
  };
}

function seriesCard(
  pick: Extract<HeroPick, { kind: 'series' }>,
  next: Show | null,
  today: string
): ComponentProps<typeof SeriesHero> {
  const { series, nights } = pick;
  const first = nights[0].show.date;
  const last = nights[nights.length - 1].show.date;
  const [y1, y2] = [first.slice(0, 4), last.slice(0, 4)];
  const href = `/series/${series.slug}`;
  return {
    // "09 JAN – 27 FEB 2027"; a run over New Year carries both years.
    dates:
      first === last
        ? `${shortDate(first)} ${y2}`
        : `${shortDate(first)}${y1 === y2 ? '' : ` ${y1}`} – ${shortDate(last)} ${y2}`,
    spec: `SERIES · ${nights.length} NIGHT${nights.length === 1 ? '' : 'S'}`,
    name: series.name,
    tagline: series.tagline,
    nights: nights.map(({ show, number }) => ({
      key: String(show.id),
      href: `/shows/${show.catalogueId}`,
      number: `NIGHT ${number}`,
      date: broadcastDate(show.date).slice(0, 10),
      lineup:
        (show.status === 'cancelled' ? 'CANCELLED · ' : show.status === 'postponed' ? 'POSTPONED · ' : '') +
        listName(show),
      past: show.date < today,
      next: next != null && Number(show.id) === Number(next.id),
    })),
    action: { href, label: `All ${nights.length === 1 ? 'about it' : 'nights'}` },
    flyer: series.flyer ? { src: series.flyer, alt: `${series.name} flyer` } : null,
  };
}

async function liveModel(wantPreview: boolean): Promise<Model> {
  const [shows, isAdmin, blocks] = await Promise.all([getAllShows(), isAdminSession(), getHomeBlocks()]);
  // A night runs until 5am, so a late show stays the next show past midnight
  // (same rule as the show page).
  const today = getNightDateCentral();

  const upcoming = shows
    .filter((s) => s.date >= today && s.announced === true)
    .sort((a, b) => a.date.localeCompare(b.date));
  const next = upcoming[0] ?? null;
  // A cancelled or postponed show isn't "sold out", whatever it had sold.
  const soldOutIds = await getSoldOutShowIds(
    upcoming.filter((s) => s.status === 'scheduled').map((s) => Number(s.id))
  );
  const isSoldOut = (s: Show) => soldOutIds.has(Number(s.id));

  const past = shows
    .filter((s) => s.date < today && s.announced === true)
    .sort((a, b) => b.date.localeCompare(a.date));

  // The hero. When something else is featured, the next show is still
  // highlighted: tagged inside a series hero that includes it, else its own
  // row under the hero. Upcoming always lists every upcoming show, even
  // ones the blocks above already show.
  const pick = await resolveHero(blocks, shows, today);
  let hero: Hero;
  let nextInHero: boolean;
  if (pick.kind === 'series') {
    hero = { kind: 'series', label: pick.label ?? 'Featured series', card: seriesCard(pick, next, today) };
    nextInHero = next != null && pick.nights.some(({ show }) => Number(show.id) === Number(next.id));
  } else if (pick.kind === 'show') {
    hero = { kind: 'show', label: pick.label ?? 'Featured show', card: showCard(pick.show, isSoldOut(pick.show)) };
    nextInHero = next != null && Number(pick.show.id) === Number(next.id);
  } else {
    hero = { kind: 'next', label: 'Next show', card: next && showCard(next, isSoldOut(next)) };
    nextInHero = true;
  }
  const nextRow = next && !nextInHero ? showRow(next, isSoldOut(next)) : null;

  return {
    stats: past.length
      ? {
          bands: new Set(past.flatMap((s) => bandNames(s).map((n) => n.toLowerCase()))).size,
          sets: past.reduce((n, s) => n + s.bands.length, 0),
        }
      : null,
    hero,
    nextRow,
    rows: upcoming.map((show) => ({ ...showRow(show, isSoldOut(show)), key: String(show.id) })),
    recordings: past
      .flatMap((show) => show.videos.map((video) => ({ show, video })))
      .slice(0, RECORDING_COUNT)
      .map(({ show, video }) => ({
        key: `${show.id}-${video.youtube}`,
        href: `/shows/${show.catalogueId}`,
        catalogueId: show.catalogueId,
        title: video.title || bandNames(show).join(' · ') || show.title,
        thumbnail: `https://i.ytimg.com/vi/${video.youtube}/mqdefault.jpg`,
      })),
    preview: isAdmin && wantPreview ? await adminPreview(shows, today) : null,
  };
}

// Unannounced upcoming shows (to their admin page) and open dates (to a new
// show on that date), merged by date.
async function adminPreview(shows: Show[], today: string): Promise<NonNullable<Model['preview']>> {
  type Row = NonNullable<Model['preview']>[number];
  const drafts: Array<[string, Row]> = shows
    .filter((s) => s.date >= today && s.announced !== true)
    .map((show) => [
      show.date,
      {
        key: `show-${show.id}`,
        href: `/admin/shows/${show.id}`,
        catalogueId: show.catalogueId,
        date: shortDate(show.date),
        lineup: listName(show),
        series: isFreshCuts(show) ? 'fc' : 'bh',
        meta: 'UNANNOUNCED',
      },
    ]);
  const open: Array<[string, Row]> = (await getOpenDates(today)).map((date) => [
    date,
    {
      key: `open-${date}`,
      href: `/admin/shows/new?date=${date}`,
      catalogueId: 'OPEN',
      date: shortDate(date),
      lineup: 'Available',
      meta: '+ ADD SHOW',
    },
  ]);
  return [...drafts, ...open].sort(([a], [b]) => a.localeCompare(b)).map(([, row]) => row);
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { sample, preview: previewParam } = await searchParams;
  const live = process.env.VERCEL_ENV === 'production' && !isStaging();
  const { stats, hero, nextRow, rows, recordings, preview } =
    sample !== undefined ? SAMPLE : await liveModel(!live || previewParam !== undefined);

  return (
    <main
      className="bg-surface-paper text-surface-ink font-commit-mono flex min-h-screen flex-col gap-8 overflow-x-clip px-4 pt-6 pb-12 sm:px-8"
      style={{ WebkitTextStroke: 0 }}
    >
      {/* ---- header, rail, intro, next show + ball ----------------------
          RailHeader draws the one continuous rail (see components/ui/
          RailHeader). --rail-h (the rail's thickness) is set here so the
          header and the hanging ball share it. Below the header, at lg, a
          grid (content | ball column) whose top edge is the rail's bottom:
          the ball spans its rows 1–3 as a subgrid — mount + wire through the
          tagline and intro rows, ball in the Next show row (in flow, so that
          row always fits it). Desktop only. The grid's top edge is the rail's
          bottom edge, so the mount hangs from the rail's underside and the
          wire never crosses it; both ends are structural, so the wire can't
          detach or overshoot.
          Horizontal: the wire is centred on a fixed line --spacing(61.5) in
          from the content's right edge; the ball is 26.2% of the content
          (360 at 1440) and centred on that line (margin = line − half the
          ball). */}
      <div className="flex flex-col [--rail-h:--spacing(1)]">
        <RailHeader entries={NAV} homeHref="/" tagline={TAGLINE} stats={stats} />

        <div className="flex flex-col lg:grid lg:grid-cols-[3fr_2fr] lg:gap-x-8">
          <div className="text-body-3 mt-3 flex flex-wrap justify-between gap-x-8 gap-y-1 lg:col-span-full lg:row-start-1">
            <p className="leading-normal">{TAGLINE}</p>
            {stats && (
              <p className="text-accent-red leading-[1.5] font-bold">
                {stats.bands} BANDS · {stats.sets} SETS
              </p>
            )}
          </div>

          <section className="mt-8 flex flex-col gap-6 lg:col-start-1 lg:row-start-3">
            <SectionHeader label={hero.label} rule="none" />
            {hero.kind === 'series' ? (
              <SeriesHero {...hero.card} />
            ) : hero.card ? (
              <NextShow {...hero.card} />
            ) : (
              <p className="text-body-1">No shows on the books right now. Check back soon.</p>
            )}
          </section>

          <DiscoBall
            hang
            className="pointer-events-none hidden w-[26.2%] justify-self-end [--disco-drop:--spacing(22)] lg:col-span-full lg:row-span-3 lg:row-start-1 lg:grid lg:grid-rows-subgrid mr-[calc(--spacing(61.5)-13.1%)]"
          />
        </div>
      </div>

      {/* ---- next show, when the hero is featuring something else ------ */}
      {nextRow && (
        <section className="flex flex-col gap-6">
          <SectionHeader label="Next show" rule="none" />
          <ShowRow {...nextRow} className="border-surface-ink border-y-2 px-3" />
        </section>
      )}

      {/* ---- upcoming -------------------------------------------------- */}
      {rows.length > 0 && (
        <section className="flex flex-col gap-6">
          <SectionHeader label="Upcoming" count={rows.length} rule="none" />
          <div className="flex flex-col">
            {rows.map(({ key, ...row }) => (
              <ShowRow key={key} {...row} />
            ))}
          </div>
        </section>
      )}

      {/* ---- admin preview: only admins get this; nothing here is public. */}
      {preview && (
        <section aria-label="Admin preview" className="flex flex-col gap-6">
          <SectionHeader label="Admin preview · not public" count={preview.length} rule="none" />
          {preview.length === 0 ? (
            <p className="text-body-3">No unannounced shows or open dates ahead.</p>
          ) : (
            <div className="flex flex-col">
              {preview.map(({ key, ...row }) => (
                <ShowRow key={key} {...row} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* ---- latest recordings ----------------------------------------- */}
      {recordings.length > 0 && (
        <section className="flex flex-col gap-6">
          <div className="flex items-baseline justify-between gap-4">
            <SectionHeader label="Latest recordings" rule="none" className="w-auto" />
            <Link href="/archive" className={buttonClassName('ghost', 's')}>
              See all in the archive
              <ButtonArrow size="s" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {recordings.map(({ key, ...card }) => (
              <RecordingCard key={key} {...card} />
            ))}
          </div>
        </section>
      )}

      <SiteFooter />
    </main>
  );
}
