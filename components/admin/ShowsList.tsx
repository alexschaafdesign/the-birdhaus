'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import SoundEngineerNameInput from './SoundEngineerNameInput';
import { FORM } from '@/components/night/form';
import { ADMIN_TYPE, buttonClassName } from './ui';
import {
  activeIssues,
  PAST_CATEGORIES,
  UPCOMING_CATEGORIES,
  type IssueCategory,
  type ShowHealthFacts,
} from '@/lib/show-health';

// The issue rules live in lib/show-health (shared with each show's Overview and
// tab bar); the list's own type is the same facts row.
export type ShowListItem = ShowHealthFacts;

// The issue keys that currently apply to a show for the given categories,
// excluding dismissed ones. Shared by the "what's needed" filter bar and its
// per-filter counts so both track computeIssues.
function activeIssueKeys(show: ShowListItem, today: string, categories: IssueCategory[]): Set<string> {
  return new Set(activeIssues(show, today, categories).map((i) => i.key));
}

// The filterable "what's needed" chips. Each maps to an issue key from
// computeIssues; `category` decides which show group (upcoming vs past) it
// applies to, matching where that issue is surfaced as a tag.
const FILTER_DEFS: { key: string; label: string; category: IssueCategory }[] = [
  { key: 'sound', label: 'Needs sound engineer', category: 'preShow' },
  { key: 'bands', label: 'Needs bands', category: 'preShow' },
  { key: 'flyer', label: 'Needs flyer', category: 'preShow' },
  { key: 'advance', label: 'Not advanced', category: 'preShow' },
  { key: 'inputs', label: 'Needs input lists', category: 'preShow' },
  { key: 'tickets', label: 'No advance tickets', category: 'statusRsvp' },
  { key: 'no-rsvps', label: 'No RSVPs yet', category: 'statusRsvp' },
  { key: 'bands-unpaid', label: 'Bands unpaid', category: 'postShow' },
  { key: 'sound-unpaid', label: 'Sound unpaid', category: 'postShow' },
  { key: 'photographer-unpaid', label: 'Photographer unpaid', category: 'postShow' },
  { key: 'videos-missing', label: 'Videos missing', category: 'postShow' },
];


const inputClass = FORM.field;

export default function ShowsList({ initialShows, today }: { initialShows: ShowListItem[]; today: string }) {
  const [shows] = useState<ShowListItem[]>(initialShows);
  const [search, setSearch] = useState('');
  const [activeFilters, setActiveFilters] = useState<Set<string>>(new Set());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // "Ask an engineer about a batch of dates" flow: a select mode that adds a
  // checkbox to each upcoming show, plus a toolbar to log one engineer as
  // 'asked' across everything selected in a single request.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [engineerName, setEngineerName] = useState('');
  const [applying, setApplying] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  function toggleSelect(id: number) {
    setSelectedIds((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setEngineerName('');
  }

  async function applyAskedEngineer() {
    const name = engineerName.trim();
    if (!name || selectedIds.size === 0) return;
    setApplying(true);
    setErrorMessage(null);
    setFlash(null);
    try {
      const res = await fetch('/api/admin/sound-engineers/bulk-asked', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, showIds: [...selectedIds] }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Failed to update — try again.');
      const added = data.added as number;
      const skipped = data.skipped as number;
      const parts = [`Asked ${data.engineer.name} about ${added} show${added === 1 ? '' : 's'}`];
      if (skipped > 0) parts.push(`${skipped} already had them`);
      setFlash(parts.join(' · '));
      exitSelectMode();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update — try again.');
    } finally {
      setApplying(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return shows;
    return shows.filter(
      (s) => s.title.toLowerCase().includes(q) || s.date.includes(q) || s.slug.includes(q)
    );
  }, [shows, search]);

  function toggleFilter(key: string) {
    setActiveFilters((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const { upcoming, past, filterCounts } = useMemo(() => {
    const upcomingAll = filtered
      .filter((s) => s.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date)); // next show first
    const pastAll = filtered
      .filter((s) => s.date < today)
      .sort((a, b) => b.date.localeCompare(a.date)); // most recent first

    // Per-filter counts over the search-filtered set (before applying the
    // "what's needed" filter), so a chip shows how many shows it would surface.
    const filterCounts: Record<string, number> = {};
    for (const def of FILTER_DEFS) {
      const group = def.category === 'postShow' ? pastAll : upcomingAll;
      filterCounts[def.key] = group.reduce(
        (n, s) => n + (activeIssueKeys(s, today, [def.category]).has(def.key) ? 1 : 0),
        0
      );
    }

    if (activeFilters.size === 0) {
      return { upcoming: upcomingAll, past: pastAll, filterCounts };
    }

    // A show matches when it has any of the active filters' issues (OR), scoped
    // to the categories that group actually surfaces.
    const matches = (s: ShowListItem, categories: IssueCategory[]) => {
      const keys = activeIssueKeys(s, today, categories);
      for (const key of activeFilters) if (keys.has(key)) return true;
      return false;
    };
    return {
      upcoming: upcomingAll.filter((s) => matches(s, UPCOMING_CATEGORIES)),
      past: pastAll.filter((s) => matches(s, PAST_CATEGORIES)),
      filterCounts,
    };
  }, [filtered, today, activeFilters]);

  return (
    <div>
      {errorMessage && (
        <div role="alert" className={`${FORM.error} mb-4 flex items-center justify-between gap-3`}>
          <span>{errorMessage}</span>
          <button type="button" onClick={() => setErrorMessage(null)} className={ADMIN_TYPE.link}>
            Dismiss
          </button>
        </div>
      )}

      {flash && (
        <div role="status" className={`${FORM.notice} mb-4 flex items-center justify-between gap-3`}>
          <span>{flash}</span>
          <button type="button" onClick={() => setFlash(null)} className={ADMIN_TYPE.link}>
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-3 items-center mb-4">
        <input
          type="text"
          placeholder="Search title, date, slug..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${inputClass} w-full max-w-sm`}
        />
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
            aria-pressed={selectMode}
            className={buttonClassName(selectMode ? 'primary' : 'secondary', 's')}
          >
            {selectMode ? 'Cancel selection' : 'Ask an engineer…'}
          </button>
          <Link
            href="/admin/events/new"
            className={buttonClassName('primary', 's')}
          >
            + New event
          </Link>
        </div>
      </div>

      {selectMode && (
        <div className="mb-4 flex flex-wrap items-center gap-3 border border-surface-ink bg-surface-paper-shade px-4 py-3">
          <span className="text-body-3 text-surface-ink/80">
            {selectedIds.size === 0
              ? 'Check the upcoming shows you asked about, then pick the engineer.'
              : `${selectedIds.size} show${selectedIds.size === 1 ? '' : 's'} selected`}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <div className="w-56">
              <SoundEngineerNameInput
                placeholder="Engineer name…"
                value={engineerName}
                onChange={setEngineerName}
                onSelect={(match) => setEngineerName(match.name)}
                className={`${inputClass} w-full`}
              />
            </div>
            <button
              type="button"
              onClick={applyAskedEngineer}
              disabled={applying || selectedIds.size === 0 || !engineerName.trim()}
              className={buttonClassName('primary', 's')}
            >
              {applying ? 'Saving…' : 'Mark asked'}
            </button>
          </div>
        </div>
      )}

      {(() => {
        const visibleDefs = FILTER_DEFS.filter(
          (d) => filterCounts[d.key] > 0 || activeFilters.has(d.key)
        );
        if (visibleDefs.length === 0) return null;
        return (
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className={`${ADMIN_TYPE.overline} text-surface-ink/60 mr-1`}>Needs</span>
            {visibleDefs.map((def) => {
              const active = activeFilters.has(def.key);
              return (
                <button
                  key={def.key}
                  type="button"
                  onClick={() => toggleFilter(def.key)}
                  aria-pressed={active}
                  className={`flex cursor-pointer items-center gap-1.5 text-data-caption-13 px-2.5 py-1 border ${
                    active
                      ? 'border-surface-ink bg-surface-ink text-surface-paper font-bold'
                      : 'border-surface-ink hover:bg-surface-paper-shade'
                  }`}
                >
                  {def.label}
                  <span className={active ? '' : 'text-surface-ink/60'}>
                    {filterCounts[def.key]}
                  </span>
                </button>
              );
            })}
            {activeFilters.size > 0 && (
              <button
                type="button"
                onClick={() => setActiveFilters(new Set())}
                className={`text-data-caption-13 ${ADMIN_TYPE.link}`}
              >
                Clear
              </button>
            )}
          </div>
        );
      })()}

      <p className={`${ADMIN_TYPE.meta} mb-3`}>
        {activeFilters.size > 0
          ? `${upcoming.length + past.length} of ${shows.length} shows shown`
          : `${filtered.length} of ${shows.length} shows shown`}
      </p>

      {upcoming.length + past.length === 0 ? (
        <p className="text-surface-ink/60 text-body-3 py-8 text-center">
          No shows match {activeFilters.size > 0 ? 'these filters' : 'this search'}.
        </p>
      ) : (
        <div className="space-y-8">
          <ShowGroup
            title="Upcoming Shows"
            shows={upcoming}
            today={today}
            issueCategories={['statusRsvp', 'preShow']}
            selectMode={selectMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
          />
          <ShowGroup
            title="Past Shows"
            shows={past}
            today={today}
            issueCategories={['postShow']}
          />
        </div>
      )}
    </div>
  );
}

function ShowGroup({
  title,
  shows,
  today,
  issueCategories,
  selectMode = false,
  selectedIds,
  onToggleSelect,
}: {
  title: string;
  shows: ShowListItem[];
  today: string;
  issueCategories: IssueCategory[];
  // Present only for the selectable (Upcoming) group's bulk "ask engineer" flow.
  selectMode?: boolean;
  selectedIds?: Set<number>;
  onToggleSelect?: (id: number) => void;
}) {
  const router = useRouter();
  const selectable = selectMode && Boolean(onToggleSelect);
  if (shows.length === 0) return null;
  return (
    <section>
      <h2 className={`${ADMIN_TYPE.overline} mb-3`}>
        {title} <span className="text-surface-ink/60">({shows.length})</span>
      </h2>
      <div className="space-y-2">
        {shows.map((show) => {
          // Open to-dos collapse to one dot; the show's own page lists them.
          const todos = activeIssues(show, today, issueCategories);
          const checked = selectedIds?.has(show.id) ?? false;
          return (
            <div
              key={show.id}
              onClick={() =>
                selectable ? onToggleSelect?.(show.id) : router.push(`/admin/shows/${show.id}`)
              }
              className={`flex items-center gap-3 border border-surface-ink px-4 py-3 cursor-pointer ${
                selectable && checked ? 'bg-surface-paper-shade' : 'bg-surface-paper hover:bg-surface-paper-shade'
              }`}
            >
              {selectable && (
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleSelect?.(show.id)}
                  onClick={(e) => e.stopPropagation()}
                  className="shrink-0 h-4 w-4 accent-surface-ink"
                  aria-label={`Select ${show.title}`}
                />
              )}
              <span className="flex w-2 shrink-0 justify-center">
                {todos.length > 0 && (
                  <span
                    className="inline-block h-2 w-2 bg-spectrum-amber"
                    title={todos.map((t) => t.label).join('\n')}
                    aria-label={`${todos.length} to do`}
                  />
                )}
              </span>
              <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                <span className="block text-body-3 text-surface-ink/60 tabular-nums sm:w-24 sm:shrink-0">
                  {show.date}
                </span>
                <span className="block font-bold truncate">{show.title}</span>
                <span className="block text-data-caption-13 text-surface-ink/60 tabular-nums sm:hidden">
                  {rsvpText(show)} · {ticketsInfo(show).text}
                </span>
              </div>
              <ShowStatus show={show} today={today} />
              <RsvpCell show={show} />
              <TicketsCell show={show} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

// Announced / Draft / Private. Past shows only mark the hidden ones: "Announced" is a pre-show state.
function ShowStatus({ show, today }: { show: ShowListItem; today: string }) {
  const label = show.announced ? (show.date >= today ? 'Announced' : '') : show.is_private ? 'Private' : 'Draft';
  return (
    <span className="w-20 shrink-0 text-right sm:text-left">
      {label && (
        <span
          className={`text-data-caption-13 px-2 py-0.5 border ${
            show.announced
              ? 'border-surface-ink text-surface-ink'
              : 'border-dashed border-surface-ink/60 text-surface-ink/60'
          }`}
        >
          {label}
        </span>
      )}
    </span>
  );
}

// Headcount, not RSVP rows: each RSVP's party size (`guests`) includes the
// person who filled it in, so the sum is how many people are expected.
function rsvpText(show: ShowListItem): string {
  const guests = show.guest_count ?? 0;
  return guests ? `${guests} guest${guests === 1 ? '' : 's'}` : 'No RSVPs';
}

function RsvpCell({ show }: { show: ShowListItem }) {
  const rsvps = show.rsvp_count ?? 0;
  return (
    <span
      className={`hidden w-24 shrink-0 text-right text-body-3 tabular-nums sm:block ${
        rsvps ? 'text-surface-ink' : 'text-surface-ink/40'
      }`}
      title={rsvps ? `${rsvpText(show)} from ${rsvps} RSVP${rsvps === 1 ? '' : 's'}` : undefined}
    >
      {rsvps ? rsvpText(show) : '—'}
    </span>
  );
}

// Tickets sold (online sales + extra heads from per-RSVP credits, measured
// against the cap if there is one) and the money taken.
function ticketsInfo(show: ShowListItem): { text: string; any: boolean; soldOut: boolean } {
  const sold = show.tickets_sold ?? 0;
  const adj = show.credited_extra ?? 0;
  const capped = typeof show.ticket_limit === 'number';
  const effective = sold + adj;
  const soldOut = capped && effective >= (show.ticket_limit as number);
  const any = sold > 0 || adj > 0 || capped;
  if (!any) return { text: 'No tickets sold', any, soldOut };
  const dollars = Math.round((show.revenue_cents ?? 0) / 100).toLocaleString();
  const cap = capped ? `/${show.ticket_limit}` : '';
  const text = `${effective}${cap} sold · $${dollars}${soldOut ? ' · SOLD OUT' : ''}`;
  return { text, any, soldOut };
}

function TicketsCell({ show }: { show: ShowListItem }) {
  const { text, any, soldOut } = ticketsInfo(show);
  const adj = show.credited_extra ?? 0;
  return (
    <span
      className={`hidden w-40 shrink-0 text-right text-body-3 tabular-nums sm:block ${
        soldOut ? 'text-accent-red font-bold' : any ? 'text-surface-ink' : 'text-surface-ink/40'
      }`}
      title={adj > 0 ? `${show.tickets_sold ?? 0} bought online + ${adj} credited` : undefined}
    >
      {any ? text : '—'}
    </span>
  );
}
