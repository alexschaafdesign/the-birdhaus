import { notFound } from 'next/navigation';
import ShowForm from '@/components/admin/ShowForm';
import ShowTabTodos from '@/components/admin/ShowTabTodos';
import { loadShowFormData } from '../form-data';

export const dynamic = 'force-dynamic';

// The Archive tab (pinned right in the tab bar): the night's videos and
// photos, which fill the show page's archive once the night is over.
export default async function ShowArchivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const showId = Number(id);
  if (!Number.isInteger(showId)) notFound();

  const data = await loadShowFormData(showId);
  if (!data) notFound();

  return (
    <div className="space-y-4">
      <ShowTabTodos showId={showId} keys={['videos-missing']} />
      <ShowForm
        mode="edit"
        embedded
        section="archive"
        initialValues={data.initialValues}
        isPast={data.isPastShow}
        nightDate={data.nightDate}
      />
    </div>
  );
}
