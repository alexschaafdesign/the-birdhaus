'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FORM } from '@/components/night/form';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { money } from '@/lib/rehearsal/format';
import { venmoMemo, venmoPayUrl } from '@/lib/rehearsal/venmo';

export interface PayableView {
  id: number;
  catalogueId: string;
  when: string; // "Wed 16 Dec · 6–9pm"
  owedCents: number;
  due: string; // "Pay by Mon 14 Dec"
  late: boolean;
}

export interface VenmoSentView {
  key: string;
  cents: number;
  when: string[];
}

// What the band still has to pay, soonest first: tick one or more, then pay on
// Square's page (card or Cash App), or by Venmo. Venmo can't tell the site, so
// they press "I've sent it" and Alex checks. `justPaid`: they're back from Square.
export default function PaySessions({
  token,
  bandName,
  sessions,
  sent,
  venmoHandle,
  justPaid,
  hasAddress,
}: {
  token: string;
  bandName: string;
  sessions: PayableView[];
  sent: VenmoSentView[];
  venmoHandle: string;
  justPaid: boolean;
  hasAddress: boolean; // already shown above, from another session
}) {
  const [picked, setPicked] = useState<number[]>(sessions.slice(0, 1).map((s) => s.id));
  const router = useRouter();
  const [venmo, setVenmo] = useState(false); // the Venmo steps are open
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = sessions.filter((s) => picked.includes(s.id));
  const total = chosen.reduce((t, s) => t + s.owedCents, 0);
  const memo = venmoMemo(chosen.map((s) => s.catalogueId).join(', '), bandName);

  async function tell(body: { bookingIds: number[]; totalCents: number } | { undo: string }) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/rehearsal/book/${token}/venmo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        setVenmo(false);
        setPicked([]);
      } else {
        setError((await res.json().catch(() => null))?.error ?? 'That didn’t save — try again.');
      }
      router.refresh();
    } catch {
      setError('That didn’t save — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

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

  if (sessions.length === 0 && sent.length === 0 && !justPaid) return null;
  return (
    <section id="pay" aria-labelledby="pay-title" className="flex flex-col gap-3">
      <SectionHeader id="pay-title" label="To pay" count={sessions.length} />
      {justPaid && (
        <p role="status" className={FORM.notice}>
          Thanks! Your payment went to Square. If a session still says it needs paying, give it a minute and reload.
        </p>
      )}
      {sent.map((s) => (
        <div key={s.key} className={`${FORM.notice} flex flex-wrap items-baseline gap-x-4 gap-y-1`}>
          <p role="status">
            You said you sent <strong>{money(s.cents)}</strong> on Venmo for {s.when.join(' and ')}. Alex will check and email you when it&apos;s confirmed.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (confirm('Haven’t sent it? This puts it back to not paid.')) tell({ undo: s.key });
            }}
            className={`${FORM.link} text-data-caption-13`}
          >
            I haven&apos;t sent it
          </button>
        </div>
      ))}
      {error && (
        <p role="alert" className={FORM.error}>
          {error}
        </p>
      )}
      {sessions.length > 0 && (
        <>
          <p className="text-body-3">
            Pay to lock in your sessions.{!hasAddress && ' You’ll get the address and door code once one is paid.'}
          </p>
          <ul className="divide-surface-ink/20 border-surface-ink/20 divide-y border-y">
            {sessions.map((s) => (
              <li key={s.id}>
                <label className="text-body-3 flex cursor-pointer flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
                  <input
                    type="checkbox"
                    checked={picked.includes(s.id)}
                    disabled={busy || venmo}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))}
                    className="accent-accent-red size-4 self-center"
                  />
                  <span className="min-w-40 font-bold">{s.when}</span>
                  <span className={s.late ? 'text-accent-red font-bold' : 'opacity-70'}>{s.due}</span>
                  <span className="ml-auto font-bold tabular-nums">{money(s.owedCents)}</span>
                </label>
              </li>
            ))}
          </ul>
          {venmo ? (
            <div className="border-surface-ink flex flex-col gap-3 border p-4">
              <p className="text-body-3">
                Send <strong>{money(total)}</strong> to <strong>@{venmoHandle}</strong> with the note <strong>{memo}</strong>
              </p>
              <a href={venmoPayUrl(venmoHandle, total, memo)} target="_blank" rel="noreferrer" className={`${FORM.link} text-body-3 w-fit`}>
                Open Venmo
              </a>
              <p className="text-body-3">Once you&apos;ve sent it, come back here and tell Alex:</p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <button
                  type="button"
                  onClick={() => tell({ bookingIds: chosen.map((s) => s.id), totalCents: total })}
                  disabled={busy}
                  className={`${FORM.primary} sm:w-fit`}
                >
                  {busy ? 'Saving…' : 'I’ve sent it'}
                </button>
                <button type="button" onClick={() => setVenmo(false)} disabled={busy} className={`${FORM.link} text-body-3`}>
                  Back
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 sm:flex-row">
                <button type="button" onClick={pay} disabled={busy || chosen.length === 0} className={`${FORM.primary} sm:w-fit`}>
                  {busy ? 'Opening Square…' : chosen.length === 0 ? 'Pick a session' : `Pay ${money(total)}`}
                </button>
                {chosen.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setVenmo(true);
                    }}
                    disabled={busy}
                    className={`${FORM.secondary} max-sm:w-full`}
                  >
                    Pay with Venmo
                  </button>
                )}
              </div>
              <p className="text-data-caption-13 opacity-70">
                Pay opens Square&apos;s page, for card or Cash App. Venmo is confirmed by hand, so the address takes a little longer.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
