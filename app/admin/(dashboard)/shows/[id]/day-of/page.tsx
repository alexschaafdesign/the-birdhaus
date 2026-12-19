import { notFound } from 'next/navigation';
import { getShowAdvanceState } from '@/lib/advance';
import { getShowInputsState } from '@/lib/inputs';
import { getDoorSign } from '@/lib/door-sign-data';
import { INPUT_CATALOG } from '@/lib/input-catalog';
import { ScheduleCard } from '@/components/hub/ShowHubView';
import DoorSignPanel from '@/components/admin/DoorSignPanel';
import ShowInputsPanel from '@/components/admin/ShowInputsPanel';
import ShowTabTodos from '@/components/admin/ShowTabTodos';

export const dynamic = 'force-dynamic';

// The Day of tab: one reference for the night, for whoever runs sound. The
// schedule (read-only here; edited on the Overview), the printable door sign,
// and each band's input
// list, typed in from their advance emails. Advancing itself is plain email.
export default async function ShowDayOfPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const showId = Number(id);
  if (!Number.isInteger(showId)) notFound();

  const [advance, inputs, sign] = await Promise.all([
    getShowAdvanceState(showId),
    getShowInputsState(showId),
    getDoorSign(showId),
  ]);
  if (!inputs || !sign) notFound();

  return (
    <div className="space-y-10">
      <ScheduleCard
        schedule={advance?.vars.schedule ?? []}
        soundcheckNotes={advance?.vars.soundcheck_notes.trim() ?? ''}
        editHref={`/admin/shows/${showId}#schedule`}
      />
      <DoorSignPanel showId={showId} sign={sign} />
      <section id="inputs" className="scroll-mt-6 space-y-4 border-t-2 border-surface-ink pt-8">
        <ShowTabTodos showId={showId} keys={['inputs']} />
        <ShowInputsPanel initial={inputs} catalog={INPUT_CATALOG} />
      </section>
    </div>
  );
}
