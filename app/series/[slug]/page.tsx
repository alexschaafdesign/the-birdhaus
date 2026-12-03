import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAllShows, getNightDateCentral, renderMarkdown, type Show } from '@/lib/shows';
import { bandNames, shortDate, isFreshCuts } from '@/lib/catalogue';
import { getSeriesBySlug } from '@/lib/series';
import { isPrivateBooking } from '@/lib/nights';
import { isAdminSession } from '@/lib/admin-session';
import AdminEditFAB from '@/components/admin/AdminEditFAB';
import { SiteFrame } from '@/components/night/SiteFrame';
import { NavLink } from '@/components/ui/NavLink';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { ShowRow } from '@/components/ui/ShowRow';

// One page per series (Winter Shindig…): its flyer and write-up, then its
// nights, each a normal show linking to /shows/BH-…. A series only groups
// shows; each night keeps its own lineup and tickets. Unannounced upcoming
// nights stay hidden (admins see them, marked), and a series with no public
// night 404s for everyone else.

export const dynamic = 'force-dynamic';

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const series = await getSeriesBySlug(slug);
  if (!series) return {};
  const description = series.tagline ?? `${series.name}, a series of nights at the BIRDHAUS.`;
  const url = `/series/${series.slug}`;
  return {
    title: series.name,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      title: series.name,
      description,
      url,
      images: series.flyer ? [{ url: series.flyer, alt: `${series.name} flyer` }] : undefined,
    },
  };
}

function nightMeta(show: Show, number: number, isPrivate: boolean): string {
  return [
    `NIGHT ${number}`,
    show.status === 'cancelled' ? 'CANCELLED' : show.status === 'postponed' ? 'POSTPONED' : null,
    isPrivate ? 'UNANNOUNCED' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export default async function SeriesPage({ params }: { params: Params }) {
  const { slug } = await params;
  const series = await getSeriesBySlug(slug);
  if (!series) notFound();

  const [isAdmin, shows] = await Promise.all([isAdminSession(), getAllShows()]);
  const nightDate = getNightDateCentral();
  const nightNumber = (s: Show) => s.series.find((m) => m.seriesId === series.id)?.nightNumber;
  const nights = shows
    .filter((s) => s.series.some((m) => m.seriesId === series.id) && (isAdmin || !isPrivateBooking(s, nightDate)))
    .sort((a, b) => a.date.localeCompare(b.date) || (nightNumber(a) ?? 1e9) - (nightNumber(b) ?? 1e9));
  if (nights.length === 0 && !isAdmin) notFound();

  // Night numbers count public nights only, so an admin's view of a hidden
  // night doesn't shift everyone else's numbering.
  const publicIds = nights.filter((s) => !isPrivateBooking(s, nightDate)).map((s) => s.id);
  const numberOf = (s: Show) => nightNumber(s) ?? publicIds.indexOf(s.id) + 1;

  const upcoming = nights.filter((s) => s.date >= nightDate);
  const past = nights.filter((s) => s.date < nightDate).reverse();
  const html = series.description ? await renderMarkdown(series.description) : '';

  const row = (s: Show) => {
    const isPrivate = isPrivateBooking(s, nightDate);
    return (
      <ShowRow
        key={s.id}
        href={isPrivate ? `/admin/shows/${s.id}` : `/shows/${s.catalogueId}`}
        catalogueId={s.catalogueId}
        date={shortDate(s.date)}
        lineup={bandNames(s).join(' · ') || s.title}
        series={isFreshCuts(s) ? 'fc' : 'bh'}
        meta={nightMeta(s, numberOf(s), isPrivate)}
        thumb={s.flyer ?? null}
      />
    );
  };

  return (
    <SiteFrame stats={null}>
      {isAdmin && <AdminEditFAB href={`/admin/series/${series.id}`} label="Edit Series" />}
      <header className="flex flex-col gap-4">
        <NavLink href="/" className="w-fit">
          ← ALL SHOWS
        </NavLink>
        <div className="flex flex-col gap-2">
          <p className="text-data-overline-11 text-accent-red font-bold tracking-[--spacing(0.625)] uppercase">
            A Birdhaus series · {nights.length} night{nights.length === 1 ? '' : 's'}
          </p>
          <h1 className="text-header-1 text-accent-red leading-none font-bold uppercase">{series.name}</h1>
        </div>
        {series.tagline && <p className="text-header-3 max-w-4xl leading-[1.15] uppercase">{series.tagline}</p>}
      </header>

      {(series.flyer || html) && (
        <div className="grid items-start gap-8 lg:grid-cols-2">
          {series.flyer && (
            <div className="max-w-xl pr-2 pb-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={series.flyer}
                alt={`${series.name} flyer`}
                className="border-surface-ink shadow-print block h-auto w-full border-2"
              />
            </div>
          )}
          {html && (
            <div
              className="text-body-2 max-w-3xl leading-normal [&_a]:underline [&_p]:mb-3 [&_ul]:list-disc [&_ul]:pl-5"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
        </div>
      )}

      {upcoming.length > 0 && (
        <section className="flex flex-col gap-6">
          <SectionHeader label="Upcoming nights" count={upcoming.length} rule="none" />
          <div className="flex flex-col">{upcoming.map(row)}</div>
        </section>
      )}

      {past.length > 0 && (
        <section className="flex flex-col gap-6">
          <SectionHeader label="Past nights" count={past.length} rule="none" />
          <div className="flex flex-col">{past.map(row)}</div>
        </section>
      )}

      {nights.length === 0 && <p className="text-body-3">No nights in this series yet.</p>}
    </SiteFrame>
  );
}
