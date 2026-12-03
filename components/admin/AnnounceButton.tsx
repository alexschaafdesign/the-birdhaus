'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { StatusMark, buttonClassName } from './ui';

// The show's Announce control, top right of the show workspace. It acts at
// once (with a confirm): announcing is its own decision, not a field that
// waits for the Overview's Save. Announced = listed on the public site.
export default function AnnounceButton({ showId, announced }: { showId: number; announced: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !announced;
    const question = next
      ? 'Announce this show? It goes up on the public site and the home page, and its date locks to its page.'
      : 'Unannounce this show? It comes off the public site. People who RSVP\'d aren\'t told.';
    if (!confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/shows/${showId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ announced: next }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Failed to update the show');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update the show');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex items-center gap-3">
        <StatusMark tone={announced ? 'ok' : 'neutral'}>{announced ? 'Announced · public' : 'Draft · hidden'}</StatusMark>
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          className={buttonClassName(announced ? 'ghost' : 'primary', 's')}
        >
          {busy ? (announced ? 'Unannouncing…' : 'Announcing…') : announced ? 'Unannounce' : 'Announce'}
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
