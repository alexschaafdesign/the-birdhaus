import { notFound } from 'next/navigation';
import SeriesForm from '@/components/admin/SeriesForm';
import { getSeriesProfile, getSeriesShows } from '@/lib/series';

export const dynamic = 'force-dynamic';

export default async function EditSeriesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const seriesId = Number(id);
  if (!Number.isInteger(seriesId)) notFound();

  const series = await getSeriesProfile(seriesId);
  if (!series) notFound();
  const shows = await getSeriesShows(seriesId);

  return (
    <main className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-8">
      <SeriesForm mode="edit" initialValues={series} linkedShows={shows} />
    </main>
  );
}
