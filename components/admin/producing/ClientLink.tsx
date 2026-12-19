'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ADMIN_TYPE, Button } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

// The project's private client page (/producing/<token>): make, copy, replace
// or turn off the link. Opening it needs no login.

const small = `text-data-caption-13 ${ADMIN_TYPE.link} disabled:opacity-40`;

export default function ClientLink({ projectId, artist, url }: { projectId: number; artist: string; url: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call(method: 'POST' | 'DELETE') {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/producing/${projectId}/link`, { method }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError('Didn’t save. Try again.');
    router.refresh();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url!);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Couldn’t copy. Select the link and copy it by hand.');
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-body-3 text-surface-ink/70">
        A read-only page for {artist}: past and upcoming sessions, the total, what’s paid and what’s left. It includes the notes on sessions,
        but not payment notes or the project’s own notes.
      </p>
      {url ? (
        <>
          <code className="text-data-caption-13 text-surface-ink/80 block border border-surface-ink px-3 py-2 break-all">{url}</code>
          <div className="flex flex-wrap gap-4">
            <button type="button" onClick={copy} className={small}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <a href={url} target="_blank" rel="noreferrer" className={small}>
              Open
            </a>
            <button
              type="button"
              disabled={busy}
              onClick={() => confirm(`Replace ${artist}’s link? The old one will stop working.`) && call('POST')}
              className={small}
            >
              Replace link
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => confirm(`Turn off ${artist}’s link? It will stop working.`) && call('DELETE')}
              className={small}
            >
              Turn off
            </button>
          </div>
        </>
      ) : (
        <Button size="s" arrow={false} type="button" disabled={busy} onClick={() => call('POST')}>
          {busy ? 'Making…' : 'Make a link'}
        </Button>
      )}
      {error && (
        <p role="alert" className={FORM.error}>
          {error}
        </p>
      )}
    </div>
  );
}
