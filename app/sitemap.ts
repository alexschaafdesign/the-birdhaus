import type { MetadataRoute } from 'next';
import { getAllShows, getNightDateCentral, getTodayCentral } from '@/lib/shows';
import { getAllBands } from '@/lib/bands';
import { getPublicPhotographers, photographerSlug } from '@/lib/photographers';
import { SITE_URL } from '@/lib/site';
import { getRehearsalSettings } from '@/lib/rehearsal/settings';
import { getPublicSeriesSlugs } from '@/lib/series';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Never lists /song-club, /w or the vanity paths (they 308 to Songhaus), or
  // /videos (it redirects to /archive).
  // /rehearsal only while its public page is switched on (otherwise it 404s).
  const { publicPageEnabled } = await getRehearsalSettings();
  const staticPaths = ['', '/archive', '/bands', '/contact', ...(publicPageEnabled ? ['/rehearsal'] : [])];
  const staticEntries: MetadataRoute.Sitemap = staticPaths.map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: 'weekly',
    priority: path === '' ? 1 : 0.7,
  }));

  const today = getTodayCentral();
  const [shows, bands, photographers, seriesSlugs] = await Promise.all([
    getAllShows(),
    getAllBands(),
    getPublicPhotographers(),
    getPublicSeriesSlugs(getNightDateCentral()),
  ]);

  const seriesEntries: MetadataRoute.Sitemap = seriesSlugs.map((slug) => ({
    url: `${SITE_URL}/series/${slug}`,
    changeFrequency: 'weekly',
    priority: 0.6,
  }));

  // Only public show pages: past shows (already happened) and announced
  // upcoming, at their one URL per night (/shows/BH-…; old slug URLs 308
  // there). Cancelled / postponed nights are noindex, so they're left out.
  const showEntries: MetadataRoute.Sitemap = shows
    .filter((show) => (show.date < today || show.announced) && show.status === 'scheduled')
    .map((show) => ({
      url: `${SITE_URL}/shows/${show.catalogueId}`,
      changeFrequency: 'monthly',
      priority: 0.6,
    }));

  const bandEntries: MetadataRoute.Sitemap = bands.map((band) => ({
    url: `${SITE_URL}/bands/${band.slug}`,
    changeFrequency: 'monthly',
    priority: 0.5,
  }));

  const photographerEntries: MetadataRoute.Sitemap = photographers.map((photographer) => ({
    url: `${SITE_URL}/photos/${photographerSlug(photographer.name)}`,
    changeFrequency: 'monthly',
    priority: 0.5,
  }));

  return [...staticEntries, ...showEntries, ...seriesEntries, ...bandEntries, ...photographerEntries];
}
