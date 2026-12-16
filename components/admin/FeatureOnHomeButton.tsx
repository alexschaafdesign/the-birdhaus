'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ADMIN_TYPE, StatusMark, buttonClassName } from './ui';

// "Feature on home" for a series or show admin page: makes it the home page
// hero (lib/home.ts) at once, or takes it off again. The full picker is
// /admin/home. `replacing` names what's featured now, for the confirm.
export default function FeatureOnHomeButton({
  kind,
  id,
  featured,
  inRotation = false,
  replacing,
}: {
  kind: 'series' | 'show';
  id: number;
  featured: boolean;
  /** One of a rotation hero's picks (managed on /admin/home). */
  inRotation?: boolean;
  replacing: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const on = !featured;
    const question = on
      ? `Feature this ${kind} as the home page's main block?` +
        (replacing ? ` It replaces ${replacing}.` : '') +
        ' The next show stays highlighted.'
      : 'Take it off the home page? The main block goes back to the next show.';
    if (!confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/home/hero', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(on ? { kind, [kind === 'series' ? 'seriesId' : 'showId']: id } : { kind: 'next' }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error ?? 'Failed to update the home page');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update the home page');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex items-center gap-3">
        {(featured || inRotation) && (
          <Link href="/admin/home" className={ADMIN_TYPE.focus}>
            <StatusMark tone="ok">{inRotation ? 'In the home rotation' : 'On the home page'}</StatusMark>
          </Link>
        )}
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          className={buttonClassName(featured ? 'ghost' : 'secondary', 's')}
        >
          {busy ? 'Saving…' : featured ? 'Take off home' : 'Feature on home'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-body-3 text-accent-red">
          {error}
        </p>
      )}
    </div>
  );
}
