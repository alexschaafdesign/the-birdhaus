'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FORM } from '@/components/night/form';
import type { LinkAction } from '@/lib/rehearsal/signed-links';

const DONE: Record<LinkAction, string> = {
  approve: 'Approved',
  decline: 'Declined',
  release: 'Cancelled',
  letstand: 'Letting it stand:',
  gotit: 'Marked paid', // the server says the rest
  notthere: 'Back to not paid',
};

// The one button on the email-link confirm page (plus an optional reason when
// declining). The POST is what acts; opening the page never does.
export default function ReviewActions({
  token,
  action,
  count,
}: {
  token: string;
  action: LinkAction;
  count: number;
}) {
  const router = useRouter();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/rehearsal/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, reason }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error ?? 'That didn’t work — try again.');
        return;
      }
      if (data.message) {
        setDone(data.message); // no refresh: the answered payment would drop off the page, and this with it
        return;
      }
      const n = data.changed.length;
      const what = `${n} block${n === 1 ? '' : 's'}`;
      setDone(
        `${DONE[action]} ${what}. ` +
          (action === 'letstand' ? 'The band has been sent the address.' : data.emailed ? 'The band has been emailed.' : 'The email to the band didn’t go out — resend it from Requests in admin.'),
      );
      router.refresh();
    } catch {
      setError('That didn’t work — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p role="status" className={FORM.notice}>
        {done}
      </p>
    );
  }

  const label = action === 'gotit' ? 'Got it, mark it paid' : action === 'notthere' ? 'Not there, tell the band' : action === 'release' ? 'Cancel it and tell the band' : action === 'letstand' ? 'Let it stand' : action === 'approve' ? (count === 1 ? 'Approve' : `Approve all ${count}`) : count === 1 ? 'Decline' : `Decline all ${count}`;
  return (
    <form onSubmit={go} className="flex flex-col gap-4">
      {action === 'release' && <p>This cancels the session and emails the band. The time opens up again.</p>}
      {action === 'gotit' && <p>This marks it paid and sends the band the address.</p>}
      {action === 'notthere' && <p>This puts it back to not paid and emails the band that you couldn&apos;t find it.</p>}
      {action === 'letstand' && <p>They keep the session and get the address and door code. They can still pay online.</p>}
      {(action === 'decline' || action === 'release') && (
        <div>
          <label htmlFor="reason" className={FORM.label}>
            Reason for the band (optional)
          </label>
          <textarea
            id="reason"
            rows={3}
            maxLength={2000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. We've got a recording session that week — any other week works."
            className={FORM.field}
          />
        </div>
      )}
      {error && (
        <p role="alert" className={FORM.error}>
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={FORM.primary}>
        {busy ? 'Working…' : label}
      </button>
    </form>
  );
}
