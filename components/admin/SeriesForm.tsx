'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { SeriesProfile, SeriesShow } from '@/lib/series';
import ImageUploadField from './ImageUploadField';
import { FORM } from '@/components/night/form';
import { PageHeader, Panel, ADMIN_TYPE, buttonClassName } from './ui';

const inputClass = FORM.field;

const LIST = '/admin/series';

// Mirrors lib/shows slugify, for the live preview only; the server re-slugifies.
function slugPreview(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export default function SeriesForm({
  mode,
  initialValues,
  linkedShows,
}: {
  mode: 'create' | 'edit';
  initialValues?: SeriesProfile;
  linkedShows?: SeriesShow[];
}) {
  const router = useRouter();
  const [name, setName] = useState(initialValues?.name ?? '');
  const [slug, setSlug] = useState(initialValues?.slug ?? '');
  // On create the slug follows the name until it's edited.
  const [slugTouched, setSlugTouched] = useState(mode === 'edit');
  const [tagline, setTagline] = useState(initialValues?.tagline ?? '');
  const [description, setDescription] = useState(initialValues?.description ?? '');
  const [flyer, setFlyer] = useState(initialValues?.flyer ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveSlug = slugTouched ? slug : slugPreview(name);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Name is required');
      return;
    }

    const payload = {
      name: name.trim(),
      slug: effectiveSlug.trim(),
      tagline: tagline.trim() || null,
      description: description.trim(),
      flyer: flyer.trim() || null,
    };

    setSubmitting(true);
    try {
      const url = mode === 'create' ? '/api/admin/series' : `/api/admin/series/${initialValues?.id}`;
      const res = await fetch(url, {
        method: mode === 'create' ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Failed to save');
      router.push(LIST);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!initialValues?.id) return;
    if (!confirm('Delete this series? Its shows stay, just no longer grouped.')) return;
    try {
      const res = await fetch(`/api/admin/series/${initialValues.id}`, { method: 'DELETE' });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Failed to delete');
      router.push(LIST);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete — try again.');
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-6">
        <PageHeader
          overline="Shows"
          title={mode === 'create' ? 'New series' : 'Edit series'}
          actions={
            <button type="button" onClick={() => router.push(LIST)} className={`text-body-3 ${ADMIN_TYPE.link}`}>
              ← Back to series
            </button>
          }
        />

        {error && (
          <div role="alert" className={`${FORM.error} flex items-center justify-between gap-3`}>
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className={ADMIN_TYPE.link}>
              Dismiss
            </button>
          </div>
        )}

        <div>
          <label htmlFor="series-name" className={FORM.label}>Name*</label>
          <input
            id="series-name"
            required
            value={name}
            placeholder="Winter Shindig"
            onChange={(e) => setName(e.target.value)}
            className={`${inputClass} w-full`}
          />
        </div>

        <div>
          <label htmlFor="series-slug" className={FORM.label}>Slug</label>
          <input
            id="series-slug"
            value={effectiveSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
            className={`${inputClass} w-full`}
          />
          <p className={`${ADMIN_TYPE.meta} mt-1`}>The series page will live at /series/{effectiveSlug || '…'}.</p>
        </div>

        <div>
          <label htmlFor="series-tagline" className={FORM.label}>Tagline</label>
          <input
            id="series-tagline"
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            placeholder="Four nights to get through the cold"
            className={`${inputClass} w-full`}
          />
        </div>

        <ImageUploadField
          label="Flyer"
          value={flyer}
          onChange={setFlyer}
          folder="flyers"
          previewClassName="mt-2 max-w-xs"
        />

        <div>
          <label htmlFor="series-description" className={FORM.label}>About the series</label>
          <textarea
            id="series-description"
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={`${inputClass} w-full resize-y`}
          />
          <p className={`${ADMIN_TYPE.meta} mt-1`}>Markdown. Shown at the top of the series page.</p>
        </div>

        <div className="border-surface-ink flex items-center justify-between border-t pt-4">
          {mode === 'edit' ? (
            <button type="button" onClick={handleDelete} className="text-body-3 text-accent-red cursor-pointer underline-offset-4 hover:underline">
              Delete series
            </button>
          ) : (
            <span />
          )}
          <button type="submit" disabled={submitting} className={buttonClassName('primary', 's')}>
            {submitting ? 'Saving...' : mode === 'create' ? 'Create series' : 'Save changes'}
          </button>
        </div>
      </form>

      {mode === 'edit' && (
        <Panel title="Nights">
          {linkedShows && linkedShows.length > 0 ? (
            <div className="space-y-1.5">
              {linkedShows.map((show) => (
                <Link
                  key={show.id}
                  href={`/admin/shows/${show.id}`}
                  className="flex items-center gap-3 text-body-3 hover:text-accent-red"
                >
                  <span className="text-surface-ink/60 text-data-caption-13 tabular-nums">{show.date}</span>
                  {show.seriesNumber != null && (
                    <span className="text-data-caption-13 font-bold">Night {show.seriesNumber}</span>
                  )}
                  <span className="truncate">{show.title}</span>
                  {show.status !== 'scheduled' && (
                    <span className="text-data-caption-13 text-surface-ink/60">({show.status})</span>
                  )}
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-data-caption-13 text-surface-ink/60">
              No shows yet. Pick this series on a show&apos;s Overview tab to add it.
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}
