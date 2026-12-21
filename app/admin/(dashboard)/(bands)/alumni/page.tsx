import Link from 'next/link';
import { getAlumni } from '@/lib/bands';
import { ADMIN_TYPE, PageHeader } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

// Every band that has played here, most plays first (the old home page's
// "BIRDHAUS alums" list).
export default async function AdminAlumniPage() {
  const alumni = await getAlumni();
  const sets = alumni.reduce((sum, band) => sum + band.plays, 0);
  return (
    <main className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Bands"
        title="Alumni"
        description={`${alumni.length} ${alumni.length === 1 ? 'band' : 'bands'}, ${sets} total ${sets === 1 ? 'set' : 'sets'}. Past shows only.`}
      />
      {alumni.length === 0 ? (
        <p className={`${ADMIN_TYPE.body} ${ADMIN_TYPE.muted}`}>No bands have played yet.</p>
      ) : (
        <ul className="gap-x-8 sm:columns-2 lg:columns-3">
          {alumni.map((band) => (
            <li
              key={band.id}
              className="border-surface-ink/20 text-body-3 flex break-inside-avoid items-baseline justify-between gap-3 border-b py-2"
            >
              <Link
                href={`/admin/bands/${band.id}`}
                className={`${ADMIN_TYPE.focus} hover:text-accent-red min-w-0 break-words underline-offset-4 hover:underline`}
              >
                {band.name}
              </Link>
              <span className="shrink-0 tabular-nums">×{band.plays}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
