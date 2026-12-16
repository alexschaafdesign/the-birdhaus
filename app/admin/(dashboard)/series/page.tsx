import SeriesList from '@/components/admin/SeriesList';
import { getSeriesList } from '@/lib/series';

export const dynamic = 'force-dynamic';

export default async function AdminSeriesPage() {
  const series = await getSeriesList();
  return (
    <main className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-8">
      <SeriesList initialSeries={series} />
    </main>
  );
}
