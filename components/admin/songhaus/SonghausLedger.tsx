'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { money, parseDollars } from '@/lib/producing/shared';
import { nextLabel, type SonghausEntry } from '@/lib/songhaus/shared';
import { ADMIN_TABLE, Button, FIELD_INLINE } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

// Money → Songhaus: the year's entries (with remove) and "Add an event".
// Each counts as Songhaus income in the month of its date.

function dateLabel(d: string) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export default function SonghausLedger({ entries, today, suggested }: { entries: SonghausEntry[]; today: string; suggested: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [label, setLabel] = useState(suggested);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cents = parseDollars(amount);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return setError('Which event? Add a name, like SAD-006.');
    if (!cents) return setError('Type the amount, like 120.');
    setSaving(true);
    setError(null);
    const res = await fetch('/api/admin/songhaus', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ receivedOn: date, label, amountCents: cents, note }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) return setError(d?.error ?? 'Didn’t save. Try again.');
    setLabel(nextLabel(label));
    setAmount('');
    setNote('');
    router.refresh();
  }

  async function remove(x: SonghausEntry) {
    if (!confirm(`Remove ${x.label} (${money(x.amountCents)})?`)) return;
    const res = await fetch(`/api/admin/songhaus/${x.id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) setError('Didn’t remove it. Try again.');
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {entries.length === 0 ? (
        <p className="text-body-3 text-surface-ink/60">Nothing recorded this year.</p>
      ) : (
        <table className={ADMIN_TABLE.table}>
          <thead className={ADMIN_TABLE.head}>
            <tr>
              <th className={ADMIN_TABLE.th}>Event</th>
              <th className={ADMIN_TABLE.th}>Date</th>
              <th className={`${ADMIN_TABLE.th} ${ADMIN_TABLE.num}`}>Donations</th>
              <th className={ADMIN_TABLE.th}>Note</th>
              <th className={ADMIN_TABLE.th}>
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((x) => (
              <tr key={x.id} className={ADMIN_TABLE.row}>
                <td className={`${ADMIN_TABLE.td} font-bold`}>{x.label}</td>
                <td className={`${ADMIN_TABLE.td} whitespace-nowrap`}>{dateLabel(x.receivedOn)}</td>
                <td className={`${ADMIN_TABLE.td} ${ADMIN_TABLE.num} font-bold`}>{money(x.amountCents)}</td>
                <td className={`${ADMIN_TABLE.td} text-surface-ink/70`}>{x.note}</td>
                <td className={`${ADMIN_TABLE.td} text-right`}>
                  <button
                    type="button"
                    onClick={() => remove(x)}
                    className="text-data-caption-13 text-accent-red cursor-pointer underline underline-offset-4 hover:no-underline"
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <form onSubmit={add} className="space-y-3 border border-surface-ink p-4">
        <span className={FORM.label}>Add an event</span>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Event"
            placeholder="Event, e.g. SAD-006"
            maxLength={100}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className={`${FIELD_INLINE} w-48`}
          />
          <input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value || today)} className={FIELD_INLINE} />
          <input
            inputMode="decimal"
            aria-label="Donations"
            placeholder="$ donations"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${FIELD_INLINE} w-32`}
          />
        </div>
        <input placeholder="Note (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={`${FIELD_INLINE} w-full`} />
        <div className="flex flex-wrap items-center gap-4">
          <Button size="s" arrow={false} type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Add'}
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
