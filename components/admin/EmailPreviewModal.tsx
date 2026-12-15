'use client';

import { useEffect, useState } from 'react';
import { FORM } from '@/components/night/form';
import { buttonClassName } from './ui';

type Email = { subject: string; html: string };
type Which = 'rsvp' | 'donation';

// The confirmation emails as they'd go out with what's in the show form now,
// saved or not. `request` is the body for /api/admin/shows/confirmation-preview.
export default function EmailPreviewModal({
  request,
  showDonation,
  onClose,
}: {
  request: Record<string, string>;
  // Only shows with our own tickets send the donation email.
  showDonation: boolean;
  onClose: () => void;
}) {
  const [emails, setEmails] = useState<Record<Which, Email> | null>(null);
  const [which, setWhich] = useState<Which>('rsvp');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // `request` is fixed when the modal opens, so this loads once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/shows/confirmation-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(request),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || 'Could not load the preview');
        if (!cancelled) setEmails(data);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load the preview');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [request]);

  const email = emails?.[which];
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface-ink/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Email preview"
        className="flex h-full w-full max-w-3xl flex-col border-2 border-surface-ink bg-surface-paper p-5"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-header-4 font-bold">Email preview</h2>
          <button type="button" autoFocus onClick={onClose} aria-label="Close preview" className="cursor-pointer hover:text-accent-red">
            ✕
          </button>
        </div>
        {showDonation && (
          <div className="mb-3 flex flex-wrap gap-2">
            {(['rsvp', 'donation'] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={which === key}
                onClick={() => setWhich(key)}
                className={buttonClassName(which === key ? 'primary' : 'secondary', 's')}
              >
                {key === 'rsvp' ? 'After an RSVP' : 'After a donation'}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p role="alert" className={FORM.error}>
            {error}
          </p>
        )}
        {!error && !email && <p className="text-body-3 text-surface-ink/60">Loading…</p>}
        {email && (
          <>
            <p className="mb-3 text-body-3">
              <span className="text-surface-ink/60">Subject: </span>
              {email.subject}
            </p>
            {/* Sandboxed: no scripts, and links open in a new tab. */}
            <iframe
              key={which}
              title="Email preview"
              srcDoc={email.html.replace('<head>', '<head><base target="_blank">')}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              className="min-h-0 w-full flex-1 border border-surface-ink"
            />
          </>
        )}
      </div>
    </div>
  );
}
