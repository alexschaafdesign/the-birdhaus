'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { METHODS, METHOD_LABELS, money, parseDollars, type Method, type Payment } from '@/lib/producing/shared';
import { ADMIN_TABLE, ADMIN_TYPE, Button, FIELD_INLINE } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

// A project's payments: the list (with edit and remove) and "Record a payment" for
// money not tied to logged sessions (a deposit, a flat fee). Each payment
// counts as Producing (or Design) income in the month it came in.

function dateLabel(d: string) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// Edit one payment, in place of its row. A payment that covers logged sessions
// shows its amount but doesn't change it: it's those sessions' total.
function EditPayment({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const router = useRouter();
  const [date, setDate] = useState(payment.receivedOn);
  const [amount, setAmount] = useState(String(payment.amountCents / 100));
  const [method, setMethod] = useState<Method>(payment.method);
  const [note, setNote] = useState(payment.note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = payment.sessions > 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cents = locked ? payment.amountCents : parseDollars(amount);
    if (!cents) return setError('Type the amount, like 250.');
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/admin/producing/payments/${payment.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ receivedOn: date, amountCents: cents, method, note }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) return setError(d?.error ?? 'Didn’t save. Try again.');
    onClose();
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="Date received"
          value={date}
          onChange={(e) => setDate(e.target.value || payment.receivedOn)}
          className={FIELD_INLINE}
        />
        {locked ? (
          <span className="text-body-3">
            <span className="font-bold">{money(payment.amountCents)}</span> for {payment.sessions} session{payment.sessions === 1 ? '' : 's'}
          </span>
        ) : (
          <input
            inputMode="decimal"
            aria-label="Amount"
            placeholder="$ amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${FIELD_INLINE} w-32`}
          />
        )}
        <select aria-label="How it was paid" value={method} onChange={(e) => setMethod(e.target.value as Method)} className={FIELD_INLINE}>
          {payment.method === '' && <option value="">Not set</option>}
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {METHOD_LABELS[m]}
            </option>
          ))}
        </select>
      </div>
      <input
        aria-label="Note"
        placeholder="Note (optional)"
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className={`${FIELD_INLINE} w-full`}
      />
      <div className="flex flex-wrap items-center gap-4">
        <Button size="s" arrow={false} type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <button type="button" onClick={onClose} className={`${ADMIN_TYPE.link} text-data-caption-13`}>
          Cancel
        </button>
        {error && (
          <span role="alert" className={FORM.error}>
            {error}
          </span>
        )}
      </div>
    </form>
  );
}

export default function Payments({ projectId, payments, today }: { projectId: number; payments: Payment[]; today: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Method>('venmo');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const cents = parseDollars(amount);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!cents) return setError('Type the amount, like 250.');
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/admin/producing/${projectId}/payments`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ receivedOn: date, amountCents: cents, method, note }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) return setError(d?.error ?? 'Didn’t save. Try again.');
    setAmount('');
    setNote('');
    router.refresh();
  }

  async function remove(p: Payment) {
    const back = p.sessions ? ` The ${p.sessions === 1 ? 'session' : `${p.sessions} sessions`} it paid for go back to outstanding.` : '';
    if (!confirm(`Remove the ${money(p.amountCents)} payment from ${dateLabel(p.receivedOn)}?${back}`)) return;
    const res = await fetch(`/api/admin/producing/payments/${p.id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) setError('Didn’t remove it. Try again.');
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {payments.length === 0 ? (
        <p className="text-body-3 text-surface-ink/60">No payments yet.</p>
      ) : (
        <table className={ADMIN_TABLE.table}>
          <thead className={ADMIN_TABLE.head}>
            <tr>
              <th className={ADMIN_TABLE.th}>Date</th>
              <th className={`${ADMIN_TABLE.th} ${ADMIN_TABLE.num}`}>Amount</th>
              <th className={ADMIN_TABLE.th}>How</th>
              <th className={ADMIN_TABLE.th}>Note</th>
              <th className={ADMIN_TABLE.th}>
                <span className="sr-only">Edit or remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) =>
              editing === p.id ? (
                <tr key={p.id} className={ADMIN_TABLE.row}>
                  <td colSpan={5} className={ADMIN_TABLE.td}>
                    <EditPayment payment={p} onClose={() => setEditing(null)} />
                  </td>
                </tr>
              ) : (
                <tr key={p.id} className={ADMIN_TABLE.row}>
                  <td className={`${ADMIN_TABLE.td} whitespace-nowrap`}>{dateLabel(p.receivedOn)}</td>
                  <td className={`${ADMIN_TABLE.td} ${ADMIN_TABLE.num} font-bold`}>{money(p.amountCents)}</td>
                  <td className={ADMIN_TABLE.td}>{p.method ? METHOD_LABELS[p.method] : ''}</td>
                  <td className={`${ADMIN_TABLE.td} text-surface-ink/70`}>
                    {[p.sessions ? `For ${p.sessions} session${p.sessions === 1 ? '' : 's'}` : '', p.note].filter(Boolean).join(' · ')}
                  </td>
                  <td className={`${ADMIN_TABLE.td} text-right whitespace-nowrap`}>
                    <button type="button" onClick={() => setEditing(p.id)} className={`${ADMIN_TYPE.link} text-data-caption-13 mr-4`}>
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(p)}
                      className="text-data-caption-13 text-accent-red cursor-pointer underline underline-offset-4 hover:no-underline"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}

      <form onSubmit={add} className="space-y-3 border border-surface-ink p-4">
        <span className={FORM.label}>Record another payment</span>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" aria-label="Date received" value={date} onChange={(e) => setDate(e.target.value || today)} className={FIELD_INLINE} />
          <input
            inputMode="decimal"
            aria-label="Amount"
            placeholder="$ amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${FIELD_INLINE} w-32`}
          />
          <select aria-label="How it was paid" value={method} onChange={(e) => setMethod(e.target.value as Method)} className={FIELD_INLINE}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_LABELS[m]}
              </option>
            ))}
          </select>
        </div>
        <input
          placeholder="Note (optional), e.g. Deposit"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={`${FIELD_INLINE} w-full`}
        />
        <div className="flex flex-wrap items-center gap-4">
          <Button size="s" arrow={false} type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Add payment'}
          </Button>
          {error && (
            <span role="alert" className={FORM.error}>
              {error}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
