import Link from 'next/link';
import { getAllShows, getNightDateCentral, type Show } from '@/lib/shows';
import { getSeriesList } from '@/lib/series';
import { getHomeBlocks, resolveHero, ROTATION_MAX } from '@/lib/home';
import { bandNames, shortDate } from '@/lib/catalogue';
import HomeHeroEditor, { type HeroOption } from '@/components/admin/HomeHeroEditor';
import { ADMIN_TYPE, PageHeader, Panel, StatusMark } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

// What the public home page leads with (lib/home.ts). The hero is the next
// show unless a series or show is featured; a featured one with nothing
// upcoming drops off by itself and the next show is back. On/off only, no
// dates. Pinned cards come later.

const lineup = (s: Show) => bandNames(s).join(' · ') || s.title;
const liveUpcoming = (s: Show, today: string) => s.announced === true && s.status === 'scheduled' && s.date >= today;

export default async function AdminHomePage() {
  const today = getNightDateCentral();
  const [blocks, shows, seriesList] = await Promise.all([getHomeBlocks(), getAllShows(), getSeriesList()]);
  const block = blocks.find((b) => b.slot === 'hero') ?? null;
  const pick = await resolveHero(blocks, shows, today);
  const upcoming = shows.filter((s) => liveUpcoming(s, today)).sort((a, b) => a.date.localeCompare(b.date));
  const next = upcoming[0] ?? null;

  const seriesOptions: HeroOption[] = seriesList.map((s) => {
    const n = upcoming.filter((sh) => sh.series.some((m) => m.seriesId === s.id)).length;
    return {
      id: s.id,
      label: `${s.name} · ${n ? `${n} upcoming night${n === 1 ? '' : 's'}` : 'nothing upcoming'}`,
      live: n > 0,
    };
  });
  const showOptions: HeroOption[] = upcoming.map((s) => ({
    id: Number(s.id),
    label: `${shortDate(s.date)} · ${s.catalogueId} · ${lineup(s)}`,
    live: true,
  }));
  // A featured show (or rotation pick) that's no longer upcoming stays
  // selectable, marked.
  const pickedShows = block?.kind === 'show' ? [block.showId] : (block?.items ?? []).map((it) => it.showId);
  for (const id of pickedShows) {
    if (id == null || showOptions.some((o) => o.id === id)) continue;
    const s = shows.find((sh) => Number(sh.id) === id);
    if (s) showOptions.unshift({ id: Number(s.id), label: `${shortDate(s.date)} · ${lineup(s)} · not upcoming`, live: false });
  }

  // A short status mark, then what it is in full on the line under it.
  let live: string;
  let detail: string | string[] | null;
  let fallback = false;
  if (block?.kind === 'rotation') {
    // The page picks one per visit, so list what it picks from.
    const names = block.items.map((it) =>
      it.showId != null
        ? showOptions.find((o) => o.id === it.showId)
        : seriesOptions.find((o) => o.id === it.seriesId)
    );
    const liveNames = names.filter((o) => o?.live).map((o) => o!.label);
    if (liveNames.length) {
      live = `Rotating · ${liveNames.length} of ${block.items.length} live`;
      detail = liveNames;
    } else {
      live = 'Next show';
      detail = next ? `${shortDate(next.date)} · ${lineup(next)}` : 'None on the books';
      fallback = true;
    }
  } else if (pick.kind === 'series') {
    live = 'Featured series';
    detail = pick.series.name;
  } else if (pick.kind === 'show') {
    live = 'Featured show';
    detail = `${shortDate(pick.show.date)} · ${lineup(pick.show)}`;
  } else {
    live = 'Next show';
    detail = next ? `${shortDate(next.date)} · ${lineup(next)}` : 'None on the books';
    fallback = block != null;
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline="Public site"
        title="Home page"
        description="What the home page leads with. It's the next show unless you feature a series or a show."
        actions={
          <Link href="/" className={ADMIN_TYPE.link} target="_blank">
            View home page ↗
          </Link>
        }
      />

      <Panel title="Live now">
        <div className="flex flex-col items-start gap-2">
          <StatusMark tone={pick.kind === 'next' ? 'neutral' : 'ok'}>{live}</StatusMark>
          {Array.isArray(detail) ? (
            <ul className="space-y-1">
              {detail.map((d) => (
                <li key={d} className={`${ADMIN_TYPE.heading} uppercase`}>
                  {d}
                </li>
              ))}
            </ul>
          ) : (
            detail && <p className={`${ADMIN_TYPE.heading} uppercase`}>{detail}</p>
          )}
        </div>
        {fallback && (
          <p className={`${ADMIN_TYPE.body} ${ADMIN_TYPE.muted} mt-3 max-w-prose`}>
            {block?.kind === 'rotation'
              ? 'A rotation is set, but none of its picks has anything upcoming and announced'
              : `A ${block?.kind} is featured, but it has nothing upcoming and announced`}
            , so the home page is showing the next show. It comes back by itself if that changes, or pick something
            else below.
          </p>
        )}
        {block?.kind === 'rotation' && !fallback && (
          <p className={`${ADMIN_TYPE.body} ${ADMIN_TYPE.muted} mt-3 max-w-prose`}>
            Each visit to the home page shows one of these at random. Picks with nothing upcoming are skipped.
          </p>
        )}
        {pick.kind !== 'next' && (
          <p className={`${ADMIN_TYPE.body} ${ADMIN_TYPE.muted} mt-3 max-w-prose`}>
            The next show still gets highlighted: tagged inside the series, or as its own row under the featured
            block.
          </p>
        )}
      </Panel>

      <Panel title="Main block">
        <HomeHeroEditor
          initial={{
            kind:
              block?.kind === 'series' || block?.kind === 'show' || block?.kind === 'rotation' ? block.kind : 'next',
            seriesId: block?.seriesId ?? null,
            showId: block?.showId ?? null,
            items: (block?.items ?? []).map((it) => (it.showId != null ? `show:${it.showId}` : `series:${it.seriesId}`)),
            label: block?.label ?? '',
          }}
          seriesOptions={seriesOptions}
          showOptions={showOptions}
          rotationMax={ROTATION_MAX}
        />
      </Panel>
    </main>
  );
}
