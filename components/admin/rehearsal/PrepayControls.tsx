'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ADMIN_TYPE } from '@/components/admin/ui';
import type { PrepayView } from '@/lib/rehearsal/prepay-view';

// Next to a session with a saved price: the price (click to change), whether
// it's been paid, and what to do when it's cancelled after paying.
const link = `text-data-caption-13 ${ADMIN_TYPE.link} disabled:opacity-40`;

export default function PrepayControls({ view: v }: { view: PrepayView }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(body: { action: string; price?: string }) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/rehearsal/bookings/${v.id}/prepay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) setError((await res.json().catch(() => null))?.error ?? 'Didn’t save — try again.');
      router.refresh();
    } catch {
      setError('Didn’t save — check your connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-3 gap-y-1">
      {v.canPrice && (
        <button
          type="button"
          disabled={busy}
          aria-label={`Price ${v.price}, change it`}
          onClick={() => {
            const price = prompt('Price for this session, in dollars:', v.priceInput);
            if (price !== null && price.trim() !== v.priceInput) act({ action: 'price', price });
          }}
          className={link}
        >
          {v.price}
        </button>
      )}
      {v.owed && <span className="text-surface-ink/60">{v.owed}</span>}
      {v.refund && (
        <>
          <span className="font-bold">{v.refund}</span>
          {v.cardRefund && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm(`Refund ${v.cardRefund} through Square? It goes back the way they paid. This can't be undone.`)) act({ action: 'refund' });
              }}
              className={link}
            >
              {busy ? 'Working…' : `Refund ${v.cardRefund}`}
            </button>
          )}
          {!v.cardRefund && (
            <button type="button" disabled={busy} onClick={() => act({ action: 'refunded' })} className={link}>
              I refunded it
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm('Keep this payment and take it off the To refund list?')) act({ action: 'norefund' });
            }}
            className={link}
          >
            Not refunding
          </button>
        </>
      )}
      {error && (
        <span role="alert" className="text-data-caption-13 text-accent-red">
          {error}
        </span>
      )}
    </span>
  );
}
