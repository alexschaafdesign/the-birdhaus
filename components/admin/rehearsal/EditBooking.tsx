'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ADMIN_TYPE, FIELD_INLINE, buttonClassName } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';
import { END_TIMES, TIMES, clock, endClock } from './times';

// "Edit" on a confirmed rehearsal in admin: change the day, the times or the
// note. The booking is changed in place (same ID, payment, gear, series). A
// moved upcoming session can email the band the new time; past ones are just
// a record fix. Admin rules: blocks don't stop it, only another booking does.

const todayInChicago = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

// The current time stays pickable even when it isn't on the half hour.
const withCurrent = (list: string[], cur: string) => (list.includes(cur) ? list : [...list, cur].sort());

export default function EditBooking({
  id,
  label,
  date: date0,
  from: from0,
  to: to0,
  note: note0,
}: {
  id: number;
  label: string; // "Wed 18 Nov, 6–9pm" (with the band's name on the calendar)
  date: string; // YYYY-MM-DD, Chicago
  from: string; // HH:MM
  to: string; // HH:MM ('00:00' = midnight)
  note: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(date0);
  const [from, setFrom] = useState(from0);
  const [to, setTo] = useState(to0);
  const [note, setNote] = useState(note0);
  const [email, setEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const moved = date !== date0 || from !== from0 || to !== to0;
  const upcoming = date >= todayInChicago();
  const emailing = email && moved && upcoming;

  function reset() {
    setDate(date0);
    setFrom(from0);
    setTo(to0);
    setNote(note0);
    setError(null);
    setOpen(false);
  }

  async function save() {
    if (!moved && note === note0) return reset();
    const when = `${new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}, ${clock(from)}–${endClock(to)}`;
    if (moved && !confirm(`Move ${label} to ${when}${emailing ? ' and email the band' : ''}?`)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/rehearsal/bookings/${id}/edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, from, to, note, email: emailing }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) return setError(d?.error ?? "Didn't save.");
      const notes: string[] = [];
      if (emailing && !d.emailed) notes.push('Saved, but the email to the band did not go out. Let them know yourself.');
      if (d.clash?.length) notes.push(`Heads up: ${d.clash.join(', ')}.`);
      if (d.withdrawn) notes.push('The change the band had asked for on this booking was withdrawn.');
      if (notes.length) alert(notes.join('\n'));
      setOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`text-data-caption-13 ${ADMIN_TYPE.link}`}>
        Edit
      </button>
    );
  }

  return (
    <div className="mt-2 w-full space-y-2 border border-surface-ink p-3">
      <p className="text-body-3 font-bold">Edit {label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" aria-label="Day" required value={date} onChange={(e) => setDate(e.target.value)} className={FIELD_INLINE} />
        <select aria-label="Start" value={from} onChange={(e) => setFrom(e.target.value)} className={FIELD_INLINE}>
          {withCurrent(TIMES, from0).map((t) => (
            <option key={t} value={t}>
              {clock(t)}
            </option>
          ))}
        </select>
        <span className="text-body-3">to</span>
        <select aria-label="End" value={to} onChange={(e) => setTo(e.target.value)} className={FIELD_INLINE}>
          {(END_TIMES.includes(to0) ? END_TIMES : [...withCurrent(TIMES.slice(1), to0), '00:00']).map((t) => (
            <option key={t} value={t}>
              {endClock(t)}
            </option>
          ))}
        </select>
      </div>
      <input
        placeholder="Note (optional — shown with the booking)"
        maxLength={2000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className={`${FIELD_INLINE} w-full`}
      />
      {moved &&
        (upcoming ? (
          <label className="text-body-3 flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="accent-surface-ink size-4" checked={email} onChange={(e) => setEmail(e.target.checked)} />
            Email the band the new time (calendar file)
          </label>
        ) : (
          <p className="text-body-3 text-surface-ink/70">A past session: fixes the record, no email.</p>
        ))}
      <div className="flex items-center gap-4">
        <button type="button" disabled={busy} onClick={save} className={buttonClassName('primary', 's')}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" disabled={busy} onClick={reset} className={`text-data-caption-13 ${ADMIN_TYPE.link}`}>
          Never mind
        </button>
        {error && <span role="alert" className={FORM.error}>{error}</span>}
      </div>
    </div>
  );
}
