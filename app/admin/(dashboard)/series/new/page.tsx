import SeriesForm from '@/components/admin/SeriesForm';

export default function NewSeriesPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-8">
      <SeriesForm mode="create" />
    </main>
  );
}
