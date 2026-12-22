import type { Metadata } from 'next';
import Link from 'next/link';
import { SONGHAUS_URL } from '@/lib/site';
import {
  archiveTotals,
  getNights,
  hasVideo,
  latestRecordings,
  ledgerDate,
  photosOf,
  seriesOf,
  type MediaFilter,
  type SeriesFilter,
} from '@/lib/archive';
import { folderPhotos } from '@/lib/archive/folder-photos';
import { stillZoom } from '@/lib/archive/stills';
import { ContactStrip } from '@/components/archive/ContactStrip';
import { ScreeningRoom, type Screening } from '@/components/archive/ScreeningRoom';
import { buttonClassName } from '@/components/ui/Button';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { SiteFrame } from '@/components/night/SiteFrame';
import { Filters, filterHref, type ArchiveView } from '@/components/night/Filters';

// The archive, pictures first: a player with the newest sets, then every night
// newest first as a full-width strip of its video stills and photos. A strip's
// caption opens the night's one page, /shows/BH-…. ?sample renders the
// fixture nights (lib/archive/fixtures.ts) to check the layout.
// ?year, ?media=video|photos and ?series narrow the strips; ?nights is how many
// are showing. ?series=fc also narrows the player to Fresh Cuts; the series'
// own page, with its write-up, is /series/fresh-cuts (where /fresh-cuts 308s).

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Archive',
    description:
      'Every night at the Birdhaus, newest first — recorded on 18 channels and more than one camera.',
    alternates: { canonical: '/archive' },
  };
}

export const dynamic = 'force-dynamic';

// Strips per page load; "Earlier nights" adds as many again.
const NIGHTS = 12;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || null;
const isMedia = (v: string | null): v is MediaFilter => v === 'video' || v === 'photos';
const isSeries = (v: string | null): v is SeriesFilter => v === 'bh' || v === 'fc';

export default async function ArchiveIndexPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const sample = params.sample !== undefined;
  const nights = await getNights(sample);

  // Unknown filter values are ignored rather than emptying the list.
  const years = [...new Set(nights.map((n) => n.date.slice(0, 4)))];
  const yearParam = one(params.year);
  const year = yearParam && years.includes(yearParam) ? yearParam : null;
  const mediaParam = one(params.media);
  const media = isMedia(mediaParam) ? mediaParam : null;
  const seriesParam = one(params.series);
  const series = isSeries(seriesParam) ? seriesParam : null;
  const view: ArchiveView = { year, media, series, sample };
  const freshCuts = series === 'fc';

  const narrowed = nights.filter(
    (n) => (!year || n.date.startsWith(year)) && (!series || seriesOf(n) === series)
  );
  // Folder lists are needed before filtering: a folder can turn out empty.
  const withPhotos = await Promise.all(
    narrowed.map(async (night) => {
      const folder = night.media.photoFolder ? await folderPhotos(night.media.photoFolder) : [];
      return { night, photos: [...photosOf(night), ...folder] };
    })
  );
  const matching = withPhotos.filter(
    ({ night, photos }) => !media || (media === 'video' ? hasVideo(night) : photos.length > 0)
  );
  const count = Math.max(NIGHTS, Math.floor(Number(one(params.nights))) || 0);
  const strips = matching.slice(0, count);
  const earlier = matching.length - strips.length;

  // Every set with video, newest first. Year and video/photos leave it alone,
  // so a set keeps playing while someone filters the strips under it.
  const screenings = latestRecordings(
    freshCuts ? nights.filter((n) => seriesOf(n) === 'fc') : nights,
    Infinity
  ).flatMap(({ night, set }): Screening[] => {
    const youtube = set.media.video?.youtube;
    if (!youtube) return [];
    return [
      {
        id: set.id,
        nightId: night.id,
        band: set.band,
        date: `${ledgerDate(night)} ${night.date.slice(0, 4)}`,
        youtube,
        zoom: stillZoom(night.id),
      },
    ];
  });

  return (
    <SiteFrame stats={nights.length ? archiveTotals(nights) : null}>
      <h1 className="sr-only">Birdhaus archive</h1>
      {screenings.length > 0 && <ScreeningRoom key={freshCuts ? 'fc' : 'all'} sets={screenings} nights={matching.length} />}

      <section id="past-shows" className="flex scroll-mt-4 flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
          <SectionHeader label="Past shows" count={matching.length} rule="none" className="sm:w-auto" />
          {/* Song-a-day editions (SAD-###) are minted and listed by Songhaus.
              /bands has no nav item, so the archive is where it's linked. */}
          <p className="text-body-3 flex flex-wrap gap-x-6 gap-y-1">
            {freshCuts && (
              <Link href="/series/fresh-cuts" className="hover:text-accent-brick underline underline-offset-4">
                About Fresh Cuts →
              </Link>
            )}
            <Link href="/bands" className="hover:text-accent-brick underline underline-offset-4">
              All bands →
            </Link>
            <a
              href={SONGHAUS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-accent-brick underline underline-offset-4"
            >
              Song-a-day editions live on Songhaus →
            </a>
          </p>
        </div>
        <p className="text-body-3 leading-normal">
          We record every set we can — 18 channels and more than one camera — and staff
          photographers shoot select nights. Choose a night to see whatever survives from it:
          video, audio, photos, notes.
        </p>
        {nights.length > 0 && <Filters years={years} view={view} />}
        {strips.length === 0 ? (
          <p className="text-body-1">
            {nights.length === 0 ? 'Nothing in the archive yet.' : 'No nights match those filters.'}
          </p>
        ) : (
          <div className="bg-surface-ink text-text-secondary -mx-4 flex flex-col gap-10 py-6 sm:-mx-8">
            {strips.map(({ night, photos }) => (
              <ContactStrip key={night.id} night={night} photos={photos} media={media} sample={sample} />
            ))}
            {earlier > 0 && (
              <Link
                href={filterHref(view, count + NIGHTS)}
                scroll={false}
                className={`${buttonClassName('secondary-on-ink', 'm')} mx-4 self-start sm:mx-8`}
              >
                EARLIER NIGHTS ({earlier})
              </Link>
            )}
          </div>
        )}
      </section>
    </SiteFrame>
  );
}
