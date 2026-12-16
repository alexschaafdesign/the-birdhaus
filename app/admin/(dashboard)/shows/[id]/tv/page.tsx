import { notFound } from 'next/navigation';
import Link from 'next/link';
import { sql } from '@/lib/db';
import { getProgramOrBlank, getAllCards } from '@/lib/tv-program';
import { getSavedScheduleRows } from '@/lib/advance';
import TvProgramControl from '@/components/admin/TvProgramControl';
import TvCardsList from '@/components/admin/TvCardsList';
import TvPreview from '@/components/admin/TvPreview';

export const dynamic = 'force-dynamic';

// Per-show TV programming (day-of). Authors this show's own program — override,
// schedule, board, cards — which the tube prefers over the global default on
// this show's date. The screensaver image pool is shared (global), edited in
// the main TV Screen settings.
export default async function ShowTvPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const showId = Number(id);
  if (!Number.isInteger(showId)) notFound();

  const bandRows = await sql<Array<{ name: string }>>`
    select coalesce(nullif(trim(sb.billed_as), ''), b.name) as name
    from show_bands sb
    join bands b on b.id = sb.band_id
    where sb.show_id = ${showId} and not sb.excluded
    order by sb.sort_order asc
  `;
  const bandNames = bandRows.map((r) => r.name);

  const [program, cards, portalSchedule] = await Promise.all([
    getProgramOrBlank(showId),
    getAllCards(showId),
    getSavedScheduleRows(showId),
  ]);

  return (
    <div className="space-y-10">
      <p className="text-body-3 text-surface-ink/60 max-w-2xl">
        You usually don’t need this page: on the night, the board shows this show’s schedule from
        the{' '}
        <Link href={`/admin/shows/${showId}#schedule`} className="underline underline-offset-4 hover:text-accent-red">
          Overview
        </Link>{' '}
        automatically. Typing board rows below replaces that for this night only.
      </p>
      <p className="text-body-3 text-surface-ink/60 max-w-2xl">
        This night’s TV program. On this show’s date the tube uses what you set here instead of the{' '}
        <Link href="/admin/tv" className="underline underline-offset-4 hover:text-accent-red">
          global default
        </Link>
        . The screensaver image pool is shared across all nights — edit it in the global{' '}
        <Link href="/admin/tv" className="underline underline-offset-4 hover:text-accent-red">
          TV Screen
        </Link>{' '}
        settings.
      </p>

      <TvProgramControl
        initialProgram={program}
        showId={showId}
        bandNames={bandNames}
        portalSchedule={portalSchedule}
      />

      <div className="border-t border-surface-ink pt-8">
        <TvPreview showId={showId} />
      </div>

      <div className="border-t border-surface-ink pt-8">
        <TvCardsList initialCards={cards} showId={showId} />
      </div>
    </div>
  );
}
