'use client';

import { useState } from 'react';
import { FORM } from '@/components/night/form';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { money } from '@/lib/rehearsal/format';

export interface PayableView {
  id: number;
  when: string; // "Wed 16 Dec · 6–9pm"
  owedCents: number;
}

// What the band hasn't paid yet, soonest first: tick one or more, then pay on
// Square's page (card or Cash App). Venmo and cash are just told, the same as
// in the confirmation email. `justPaid`: they're back from Square.
export default function PaySessions({
  token,
  sessions,
  venmoHandle,
  justPaid,
}: {
  token: string;
  sessions: PayableView[];
  venmoHandle: string;
  justPaid: boolean;
}) {
  const [picked, setPicked] = useState<number[]>(sessions.slice(0, 1).map((s) => s.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = sessions.filter((s) => picked.includes(s.id));
  const total = chosen.reduce((t, s) => t + s.owedCents, 0);

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/rehearsal/book/${token}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingIds: chosen.map((s) => s.id) }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.url) {
        window.location.assign(data.url); // stays busy until Square's page opens
        return;
      }
      setError(data?.error ?? 'Couldn’t open the payment page — try again.');
    } catch {
      setError('Couldn’t open the payment page — check your connection and try again.');
    }
    setBusy(false);
  }

  if (sessions.length === 0 && !justPaid) return null;
  return (
    <section id="pay" aria-labelledby="pay-title" className="flex flex-col gap-3">
      <SectionHeader id="pay-title" label="To pay" count={sessions.length} />
      {justPaid && (
        <p role="status" className={FORM.notice}>
          Thanks! Your payment went to Square. If a session still says it needs paying, give it a minute and reload.
        </p>
      )}
      {error && (
        <p role="alert" className={FORM.error}>
          {error}
        </p>
      )}
      {sessions.length > 0 && (
        <>
          <ul className="divide-surface-ink/20 border-surface-ink/20 divide-y border-y">
            {sessions.map((s) => (
              <li key={s.id}>
                <label className="text-body-3 flex cursor-pointer flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                  <input
                    type="checkbox"
                    checked={picked.includes(s.id)}
                    disabled={busy}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))}
                    className="accent-accent-red size-4 self-center"
                  />
                  <span className="min-w-40 font-bold">{s.when}</span>
                  <span className="ml-auto font-bold tabular-nums">{money(s.owedCents)}</span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" onClick={pay} disabled={busy || chosen.length === 0} className={`${FORM.primary} sm:w-fit`}>
            {busy ? 'Opening Square…' : chosen.length === 0 ? 'Pick a session' : `Pay ${money(total)} by card or Cash App`}
          </button>
          <p className="text-body-3">
            Or Venmo <strong>@{venmoHandle}</strong>, or cash: leave it on top of the snare drum before you leave, thanks!
          </p>
        </>
      )}
    </section>
  );
}
