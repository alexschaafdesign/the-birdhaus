'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { StatusMark, buttonClassName } from './ui';

type Change = { announced: boolean } | { isPrivate: boolean };

// The show's public status, top right of the show workspace: Announced, Draft
// or Private. Buttons act at once (announcing or hiding asks first): this is
// its own decision, not a field that waits for the Overview's Save.
//   Announced  listed on the public site
//   Draft      hidden, not announced yet
//   Private    hidden for good: never on the public site, even once it's past
export default function AnnounceButton({
  showId,
  announced,
  isPrivate,
}: {
  showId: number;
  announced: boolean;
  isPrivate: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(change: Change, question?: string) {
    if (question && !confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/shows/${showId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(change),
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

  const announce = () =>
    save(
      { announced: true },
      'Announce this show? It goes up on the public site and the home page, and its date locks to its page.'
    );
  const unannounce = () =>
    save({ announced: false }, "Unannounce this show? It comes off the public site. People who RSVP'd aren't told.");
  const makePrivate = () =>
    save(
      { isPrivate: true },
      announced
        ? "Make this show private? It comes off the public site and stays off, including the Archive. People who RSVP'd aren't told."
        : undefined
    );

  const label = isPrivate ? 'Private · never public' : announced ? 'Announced · public' : 'Draft · hidden';

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <StatusMark tone={announced ? 'ok' : 'neutral'}>{label}</StatusMark>
        {isPrivate ? (
          <button type="button" onClick={() => save({ isPrivate: false })} disabled={busy} className={buttonClassName('ghost', 's')}>
            Back to draft
          </button>
        ) : (
          <>
            <button type="button" onClick={makePrivate} disabled={busy} className={buttonClassName('ghost', 's')}>
              Make private
            </button>
            <button
              type="button"
              onClick={announced ? unannounce : announce}
              disabled={busy}
              className={buttonClassName(announced ? 'ghost' : 'primary', 's')}
            >
              {announced ? 'Unannounce' : 'Announce'}
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-body-3 text-accent-red">
          {error}
        </p>
      )}
    </div>
  );
}
