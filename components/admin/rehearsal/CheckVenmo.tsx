'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ADMIN_TYPE, buttonClassName } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

export interface VenmoClaimView {
  key: string;
  bandId: number;
  bandName: string;
  total: string; // "$40"
  said: string; // "Mon 14 Dec"
  sessions: string[]; // "RH-261218 · Friday 18 December, 10–11am"
}

// Venmo payments bands say they've sent. Only there when one is waiting.
export default function CheckVenmo({ claims }: { claims: VenmoClaimView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function answer(c: VenmoClaimView, a: 'gotit' | 'notthere') {
    if (a === 'notthere' && !confirm(`Tell ${c.bandName} you couldn't find their ${c.total} on Venmo?`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/rehearsal/venmo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: c.key, answer: a }),
      });
      const d = await res.json().catch(() => null);
      setMessage(res.ok ? { ok: true, text: d.message } : { ok: false, text: d?.error ?? 'Didn’t save — try again.' });
      router.refresh();
    } catch {
      setMessage({ ok: false, text: 'Didn’t save — check your connection.' });
    } finally {
      setBusy(false);
    }
  }

  if (claims.length === 0 && !message) return null;
  return (
    <section id="venmo" className="space-y-3">
      <h2 className={ADMIN_TYPE.heading}>
        Check Venmo {claims.length > 0 && <span className="text-surface-ink/60">({claims.length})</span>}
      </h2>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? FORM.notice : FORM.error}>
          {message.text}
        </p>
      )}
      {claims.length > 0 && (
        <ul className="divide-y divide-surface-ink/20 border border-surface-ink text-body-3">
          {claims.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
              <div className="min-w-56 flex-1">
                <p>
                  <Link href={`/admin/rehearsal/bands/${c.bandId}`} className="font-bold hover:text-accent-red underline-offset-4 hover:underline">
                    {c.bandName}
                  </Link>{' '}
                  says they sent <span className="font-bold">{c.total}</span> <span className="text-surface-ink/60">({c.said})</span>
                </p>
                {c.sessions.map((s) => (
                  <p key={s} className="text-surface-ink/60">{s}</p>
                ))}
              </div>
              <button type="button" disabled={busy} onClick={() => answer(c, 'gotit')} className={buttonClassName('primary', 's')}>
                Got it
              </button>
              <button type="button" disabled={busy} onClick={() => answer(c, 'notthere')} className={buttonClassName('secondary', 's')}>
                Not there
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
