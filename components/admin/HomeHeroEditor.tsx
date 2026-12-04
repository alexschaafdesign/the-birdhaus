'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ADMIN_TYPE, Field, Input, Notice, Select, buttonClassName } from './ui';
import { FORM } from '@/components/night/form';

// Picks the home page hero (/admin/home): the next show, a series or a show,
// with an optional heading. Saved at once via PUT /api/admin/home/hero.

export type HeroOption = { id: number; label: string; live: boolean };
type Kind = 'next' | 'series' | 'show';
type State = { kind: Kind; seriesId: number | null; showId: number | null; label: string };

const DEFAULT_LABEL: Record<Kind, string> = { next: 'Next show', series: 'Featured series', show: 'Featured show' };

export default function HomeHeroEditor({
  initial,
  seriesOptions,
  showOptions,
}: {
  initial: State;
  seriesOptions: HeroOption[];
  showOptions: HeroOption[];
}) {
  const router = useRouter();
  const [form, setForm] = useState<State>(initial);
  const [saved, setSaved] = useState<State>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const missing =
    (form.kind === 'series' && !form.seriesId) || (form.kind === 'show' && !form.showId);
  const set = (patch: Partial<State>) => {
    setForm((f) => ({ ...f, ...patch }));
    setNotice(null);
  };

  async function save() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/home/hero', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: form.kind,
          seriesId: form.seriesId,
          showId: form.showId,
          label: form.label,
        }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? `Save failed (${res.status})`);
      setSaved(form);
      const waiting = form.kind === 'series' && seriesOptions.find((o) => o.id === form.seriesId)?.live === false;
      setNotice(
        form.kind === 'next'
          ? 'Home page is back to the next show.'
          : waiting
            ? 'Saved. It shows once the series has an upcoming announced night.'
            : 'Saved. The home page shows it now.'
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  const choice = (kind: Kind, title: string, hint: string) => (
    <label className={`${ADMIN_TYPE.body} flex cursor-pointer items-start gap-2`}>
      <input
        type="radio"
        name="hero-kind"
        checked={form.kind === kind}
        onChange={() => set({ kind })}
        className={`accent-surface-ink mt-1 size-4 ${ADMIN_TYPE.focus}`}
      />
      <span>
        <span className="font-bold">{title}</span>
        <span className={`${ADMIN_TYPE.meta} block`}>{hint}</span>
      </span>
    </label>
  );

  return (
    <div className="max-w-2xl space-y-5">
      <fieldset className="space-y-3">
        <legend className="sr-only">Main block</legend>
        {choice('next', 'Next show', 'The default: the next announced show, big.')}
        {choice('series', 'A series', 'Its flyer, write-up and nights, with the next show tagged.')}
        {form.kind === 'series' && (
          <Select
            aria-label="Series"
            value={form.seriesId ?? ''}
            onChange={(e) => set({ seriesId: e.target.value ? Number(e.target.value) : null })}
            className="ml-6 w-[calc(100%-1.5rem)]"
          >
            <option value="">Choose a series…</option>
            {seriesOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
        {choice('show', 'A show', 'One upcoming show as the big block; the next show gets a row under it.')}
        {form.kind === 'show' && (
          <Select
            aria-label="Show"
            value={form.showId ?? ''}
            onChange={(e) => set({ showId: e.target.value ? Number(e.target.value) : null })}
            className="ml-6 w-[calc(100%-1.5rem)]"
          >
            <option value="">Choose a show…</option>
            {showOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </fieldset>

      {form.kind !== 'next' && (
        <Field label="Heading" hint="Over the block. Leave empty for the default.">
          <Input
            value={form.label}
            maxLength={60}
            placeholder={DEFAULT_LABEL[form.kind]}
            onChange={(e) => set({ label: e.target.value })}
          />
        </Field>
      )}

      {form.kind === 'series' && seriesOptions.find((o) => o.id === form.seriesId)?.live === false && (
        <p className={`${ADMIN_TYPE.body} ${ADMIN_TYPE.muted}`}>
          This series has nothing upcoming and announced, so the home page will keep showing the next show until it
          does.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={!dirty || missing || saving}
          className={buttonClassName('primary', 's')}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {error && (
          <p role="alert" className={FORM.error}>
            {error}
          </p>
        )}
      </div>
      {notice && <Notice>{notice}</Notice>}
    </div>
  );
}
