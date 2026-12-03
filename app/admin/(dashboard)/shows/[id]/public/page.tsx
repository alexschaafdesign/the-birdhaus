import { notFound, redirect } from 'next/navigation';
import { sql } from '@/lib/db';
import { getNightDateCentral } from '@/lib/shows';

export const dynamic = 'force-dynamic';

// The old Public page tab, split up: Description went to the Overview, Tickets
// to the RSVPs tab, Videos / Photos to the Archive tab. Old links land on the
// tab that matters for the show now: Archive once it's past, RSVPs before.
export default async function ShowPublicRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const showId = Number(id);
  if (!Number.isInteger(showId)) notFound();

  const [show] = await sql<{ date: string }[]>`select date::text as date from shows where id = ${showId}`;
  if (!show) notFound();
  redirect(`/admin/shows/${showId}/${show.date < getNightDateCentral() ? 'archive' : 'door#tickets'}`);
}
