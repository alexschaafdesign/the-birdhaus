import { notFound } from 'next/navigation';
import { getShowAdvanceState } from '@/lib/advance';
import { getShowInputsState } from '@/lib/inputs';
import { INPUT_CATALOG } from '@/lib/input-catalog';
import { ScheduleCard } from '@/components/hub/ShowHubView';
import ShowInputsPanel from '@/components/admin/ShowInputsPanel';
import ShowTabTodos from '@/components/admin/ShowTabTodos';

export const dynamic = 'force-dynamic';

// The Day of tab: one reference for the night, for whoever runs sound. The
// schedule (read-only here; edited on the Overview) and each band's input
// list, typed in from their advance emails. Advancing itself is plain email.
export default async function ShowDayOfPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const showId = Number(id);
  if (!Number.isInteger(showId)) notFound();

  const [advance, inputs] = await Promise.all([getShowAdvanceState(showId), getShowInputsState(showId)]);
  if (!inputs) notFound();

  return (
    <div className="space-y-10">
      <ScheduleCard
        schedule={advance?.vars.schedule ?? []}
        soundcheckNotes={advance?.vars.soundcheck_notes.trim() ?? ''}
        editHref={`/admin/shows/${showId}#schedule`}
      />
      <section id="inputs" className="scroll-mt-6 space-y-4 border-t-2 border-surface-ink pt-8">
        <ShowTabTodos showId={showId} keys={['inputs']} />
        <ShowInputsPanel initial={inputs} catalog={INPUT_CATALOG} />
      </section>
    </div>
  );
}
