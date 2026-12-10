import { notFound } from 'next/navigation';
import SeriesForm from '@/components/admin/SeriesForm';
import { getSeriesProfile, getSeriesShows } from '@/lib/series';
import { getHeroForButton } from '@/lib/home';
import FeatureOnHomeButton from '@/components/admin/FeatureOnHomeButton';

export const dynamic = 'force-dynamic';

export default async function EditSeriesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const seriesId = Number(id);
  if (!Number.isInteger(seriesId)) notFound();

  const series = await getSeriesProfile(seriesId);
  if (!series) notFound();
  const [shows, hero] = await Promise.all([getSeriesShows(seriesId), getHeroForButton('series', seriesId)]);

  return (
    <main className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-8">
      <div className="mb-4 flex justify-end">
        <FeatureOnHomeButton kind="series" id={seriesId} featured={hero.featured} inRotation={hero.inRotation} replacing={hero.replacing} />
      </div>
      <SeriesForm mode="edit" initialValues={series} linkedShows={shows} />
    </main>
  );
}
