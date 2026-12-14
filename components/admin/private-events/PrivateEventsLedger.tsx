'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { money, parseDollars } from '@/lib/producing/shared';
import type { PrivateEvent } from '@/lib/private-events/shared';
import { ADMIN_TABLE, Button, FIELD_INLINE } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

// Money → Private events: the year's events (with edit and remove) and "Add an
// event". Each counts as income in the month of its date.

function dateLabel(d: string) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

const ROW_ACTION = 'text-data-caption-13 cursor-pointer underline underline-offset-4 hover:no-underline';

// Adds an event, or edits `event` when given one.
function EventForm({ event, today, onDone }: { event?: PrivateEvent; today: string; onDone?: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(event?.name ?? '');
  const [date, setDate] = useState(event?.eventOn ?? today);
  const [amount, setAmount] = useState(event ? money(event.amountCents).slice(1) : '');
  const [note, setNote] = useState(event?.note ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseDollars(amount);
    if (!name.trim()) return setError('Which event? Add a name.');
    if (!cents) return setError('Type the income, like 600.');
    setSaving(true);
    setError(null);
    const res = await fetch(event ? `/api/admin/private-events/${event.id}` : '/api/admin/private-events', {
      method: event ? 'PUT' : 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ eventOn: date, name, amountCents: cents, note }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) return setError(d?.error ?? 'Didn’t save. Try again.');
    if (!event) {
      setName('');
      setAmount('');
      setNote('');
    }
    onDone?.();
    router.refresh();
  }

  return (
    <form onSubmit={save} aria-label={event ? `Edit ${event.name}` : 'Add an event'} className="space-y-3 border border-surface-ink p-4">
      <div className="flex flex-wrap items-end gap-2">
        <label>
          <span className={FORM.label}>Event</span>
          <input
            autoFocus={!!event}
            placeholder="e.g. Holiday party"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={`${FIELD_INLINE} w-64`}
          />
        </label>
        <label>
          <span className={FORM.label}>Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value || (event?.eventOn ?? today))} className={FIELD_INLINE} />
        </label>
        <label>
          <span className={FORM.label}>Income</span>
          <input inputMode="decimal" placeholder="$" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${FIELD_INLINE} w-32`} />
        </label>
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
          {saving ? 'Saving…' : event ? 'Save' : 'Add event'}
        </Button>
        {event && (
          <button type="button" onClick={onDone} disabled={saving} className={ROW_ACTION}>
            Cancel
          </button>
        )}
        {error && (
          <span role="alert" className={FORM.error}>
            {error}
          </span>
        )}
      </div>
    </form>
  );
}

export default function PrivateEventsLedger({ events, today }: { events: PrivateEvent[]; today: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(x: PrivateEvent) {
    if (!confirm(`Remove ${x.name} (${money(x.amountCents)})?`)) return;
    setError(null);
    const res = await fetch(`/api/admin/private-events/${x.id}`, { method: 'DELETE' }).catch(() => null);
    if (!res?.ok) setError('Didn’t remove it. Try again.');
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {events.length === 0 ? (
        <p className="text-body-3 text-surface-ink/60">Nothing recorded this year.</p>
      ) : (
        <table className={ADMIN_TABLE.table}>
          <thead className={ADMIN_TABLE.head}>
            <tr>
              <th className={ADMIN_TABLE.th}>Event</th>
              <th className={ADMIN_TABLE.th}>Date</th>
              <th className={`${ADMIN_TABLE.th} ${ADMIN_TABLE.num}`}>Income</th>
              <th className={ADMIN_TABLE.th}>Note</th>
              <th className={ADMIN_TABLE.th}>
                <span className="sr-only">Edit or remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {events.map((x) =>
              x.id === editing ? (
                <tr key={x.id} className="border-surface-ink/20 border-b">
                  <td colSpan={5} className="py-3">
                    <EventForm event={x} today={today} onDone={() => setEditing(null)} />
                  </td>
                </tr>
              ) : (
                <tr key={x.id} className={ADMIN_TABLE.row}>
                  <td className={`${ADMIN_TABLE.td} font-bold`}>{x.name}</td>
                  <td className={`${ADMIN_TABLE.td} whitespace-nowrap`}>{dateLabel(x.eventOn)}</td>
                  <td className={`${ADMIN_TABLE.td} ${ADMIN_TABLE.num} font-bold`}>{money(x.amountCents)}</td>
                  <td className={`${ADMIN_TABLE.td} text-surface-ink/70`}>{x.note}</td>
                  <td className={`${ADMIN_TABLE.td} text-right whitespace-nowrap`}>
                    <button type="button" onClick={() => setEditing(x.id)} aria-label={`Edit ${x.name}`} className={`${ROW_ACTION} mr-4`}>
                      Edit
                    </button>
                    <button type="button" onClick={() => remove(x)} aria-label={`Remove ${x.name}`} className={`${ROW_ACTION} text-accent-red`}>
                      Remove
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}
      {error && (
        <p role="alert" className={FORM.error}>
          {error}
        </p>
      )}
      <EventForm today={today} />
    </div>
  );
}
