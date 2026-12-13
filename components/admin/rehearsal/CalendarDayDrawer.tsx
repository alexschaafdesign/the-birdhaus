'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ADMIN_TYPE, FIELD_INLINE, buttonClassName } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';
import { TOUR_MINUTES } from '@/lib/rehearsal/request-rules';
import TourBadge from './TourBadge';
import CancelBooking from './CancelBooking';
import EditBooking from './EditBooking';
import { END_TIMES, TIMES, clock, endClock } from './times';

// The Rehearsal calendar's day drawer: what's on the day, its open stretches,
// and "Add a rehearsal" (a band + time, confirmed straight away: future ones
// can email the band, past ones are a record and can be marked paid). A band
// that isn't signed up can be typed in by name instead: that saves a hold
// (lib/rehearsal/holds.ts), which closes the time with no email or payment.
// A tour (someone coming to see the space) needs a signed-up band: 30 minutes,
// no payment, and the email is the tour confirmation.
// Blocks show here read-only; they're added and removed on the master Calendar.

export interface DrawerDay {
  date: string; // YYYY-MM-DD
  title: string; // "Wednesday 18 November"
  open: string[]; // "10am–5:30pm"
  shows: string[];
  blocks: Array<{ id: number; label: string; note: string; multiDay: boolean }>;
  bookings: Array<{
    id: number;
    bandId: number;
    label: string;
    tour: boolean;
    status: string;
    conflict: boolean;
    started: boolean;
    cancelLabel: string;
    cardRefund: string | null;
    edit: { date: string; from: string; to: string; note: string };
  }>;
  holds: Array<{ id: number; label: string; note: string; removeLabel: string }>;
}

// The band picker's "type a name" choice.
const TYPED = 'typed';

const label = FORM.label;
const input = `${FIELD_INLINE} disabled:opacity-40`;

const PAID: Array<[string, string]> = [
  ['', 'Not yet'],
  ['venmo', 'Paid · Venmo'],
  ['cash', 'Paid · Cash'],
  ['square', 'Paid · Card'],
  ['comped', 'Comped'],
];

// "18:00" + 30 -> "18:30"; stops at midnight ('00:00' as an end).
function plus(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const t = Math.min(h * 60 + m + minutes, 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

export default function CalendarDayDrawer({
  day,
  closeHref,
  bands,
  past,
}: {
  day: DrawerDay;
  closeHref: string;
  bands: Array<{ id: number; name: string }>;
  past: boolean; // the day is before today
}) {
  const router = useRouter();
  // Add a rehearsal
  const [tour, setTour] = useState(false);
  const [bandId, setBandId] = useState('');
  const [typedName, setTypedName] = useState('');
  const [rFrom, setRFrom] = useState('18:00');
  const [rTo, setRTo] = useState('21:00');
  const [rNote, setRNote] = useState('');
  const [sendEmail, setSendEmail] = useState(!past);
  const [paid, setPaid] = useState('');
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const typed = bandId === TYPED;
  const bandName = typed ? typedName.trim() : bands.find((b) => String(b.id) === bandId)?.name;

  function pickKind(next: boolean) {
    if (next === tour) return;
    setTour(next);
    setRTo(plus(rFrom, next ? TOUR_MINUTES : 180));
    if (next && typed) setBandId('');
    setPaid('');
  }

  async function addHold(when: string) {
    if (!bandName) return setAddMsg({ ok: false, text: 'Type the band’s name.' });
    if (!confirm(`Add ${bandName}, ${day.title} ${when}? (Not signed up: no email, no payment.)`)) return;
    setAdding(true);
    setAddMsg(null);
    try {
      const res = await fetch('/api/admin/rehearsal/holds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bandName, date: day.date, from: rFrom, to: rTo, note: rNote }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) return setAddMsg({ ok: false, text: d?.error ?? "Didn't save." });
      setAddMsg({ ok: true, text: `Added ${bandName}.` });
      setTypedName('');
      setRNote('');
      router.refresh();
    } finally {
      setAdding(false);
    }
  }

  async function removeHold(h: DrawerDay['holds'][number]) {
    if (!confirm(`Remove ${h.removeLabel}? This frees the slot.`)) return;
    setRemoving(h.id);
    try {
      const res = await fetch(`/api/admin/rehearsal/holds/${h.id}`, { method: 'DELETE' });
      if (!res.ok) alert("Didn't remove it.");
      router.refresh();
    } finally {
      setRemoving(null);
    }
  }

  async function addRehearsal(e: React.FormEvent) {
    e.preventDefault();
    if (!bandId) return setAddMsg({ ok: false, text: 'Pick a band.' });
    const when = `${clock(rFrom)}–${endClock(rTo)}`;
    if (typed) return addHold(when);
    const emailing = sendEmail && !past;
    if (!confirm(`Add ${tour ? 'a tour for ' : ''}${bandName}, ${day.title} ${when}${emailing ? ` and email ${bandName} the confirmation` : ''}?`)) return;
    setAdding(true);
    setAddMsg(null);
    try {
      const res = await fetch('/api/admin/rehearsal/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: tour ? 'tour' : 'rehearsal', bandId: Number(bandId), date: day.date, from: rFrom, to: rTo, note: rNote, email: emailing, paid: paid || null }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) return setAddMsg({ ok: false, text: d?.error ?? "Didn't save." });
      const parts = [`Added ${d.catalogueId}.`];
      if (d.past) parts.push(`Past ${tour ? 'tour' : 'session'}, so no email.`);
      else if (emailing) parts.push(d.emailed ? `${bandName} emailed.` : 'The email did not go out — use Resend on Requests.');
      if (d.clash?.length) parts.push(`Heads up: ${d.clash.join(', ')}.`);
      setAddMsg({ ok: !d.clash?.length && (!emailing || d.emailed || d.past), text: parts.join(' ') });
      setRNote('');
      setPaid('');
      router.refresh();
    } finally {
      setAdding(false);
    }
  }

  return (
    <>
      <Link href={closeHref} scroll={false} aria-label="Close" className="bg-surface-ink/60 fixed inset-0 z-40" />
      <aside
        role="dialog"
        aria-label={day.title}
        className="fixed inset-y-0 right-0 z-50 w-full max-w-md space-y-5 overflow-y-auto border-l-2 border-surface-ink bg-surface-paper p-5 text-body-3"
      >
        <div className="flex items-baseline justify-between gap-4">
          <h3 className={ADMIN_TYPE.heading}>{day.title}</h3>
          <Link href={closeHref} scroll={false} className={ADMIN_TYPE.link}>
            Close
          </Link>
        </div>

        <div className="space-y-1">
          <span className={label}>Open to bands</span>
          <p>{day.open.length ? day.open.join(' · ') : <span className="text-surface-ink/60">Nothing open</span>}</p>
        </div>

        {day.shows.length > 0 && (
          <ul className="space-y-1">
            {day.shows.map((t) => (
              <li key={t} className="text-spectrum-violet font-bold">Show: {t}</li>
            ))}
          </ul>
        )}

        {day.holds.length > 0 && (
          <div className="space-y-1">
            <span className={label}>Not signed up</span>
            <ul className="space-y-1">
              {day.holds.map((h) => (
                <li key={h.id} className="flex flex-wrap items-baseline gap-x-3">
                  <span>
                    {h.label}
                    {h.note && <span className="text-surface-ink/60"> · {h.note}</span>}
                  </span>
                  <button
                    type="button"
                    disabled={removing === h.id}
                    onClick={() => removeHold(h)}
                    className={`text-data-caption-13 ${ADMIN_TYPE.link} hover:text-accent-red disabled:opacity-40`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {day.bookings.length > 0 && (
          <div className="space-y-1">
            <span className={label}>Bookings</span>
            <ul className="space-y-1">
              {day.bookings.map((b) => (
                <li key={b.id} className="flex flex-wrap items-baseline gap-x-3">
                  <Link
                    href={`/admin/rehearsal/bands/${b.bandId}`}
                    className={`underline-offset-4 hover:underline ${b.conflict ? 'text-accent-red font-bold' : b.status === 'confirmed' ? '' : 'text-surface-ink/70'}`}
                  >
                    {b.conflict ? '⚠ ' : ''}
                    {b.tour && <><TourBadge />{' '}</>}
                    {b.label} · {b.status}
                  </Link>
                  {b.status === 'confirmed' && <EditBooking id={b.id} label={b.cancelLabel} {...b.edit} />}
                  {b.status === 'confirmed' && <CancelBooking id={b.id} label={b.cancelLabel} started={b.started} cardRefund={b.cardRefund} />}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-2">
          <span className={label}>Blocks</span>
          {day.blocks.length === 0 ? (
            <p className="text-surface-ink/60">None.</p>
          ) : (
            <ul className="space-y-1">
              {day.blocks.map((b) => (
                <li key={b.id} className="flex items-baseline justify-between gap-3">
                  <span>
                    ■ {b.label}
                    {b.note && <span className="text-surface-ink/60"> · {b.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <form onSubmit={addRehearsal} className="space-y-3 border-2 border-surface-ink p-4">
          <span className={label}>Add a {tour ? 'tour' : 'rehearsal'}</span>
          <div role="radiogroup" aria-label="Type" className="flex gap-5">
            {([[false, 'Rehearsal'], [true, 'Tour']] as const).map(([value, text]) => (
              <label key={text} className="flex cursor-pointer items-center gap-2">
                <input type="radio" name="kind" className="accent-surface-ink size-4" checked={tour === value} onChange={() => pickKind(value)} />
                {text}
              </label>
            ))}
          </div>
          <select aria-label="Band" value={bandId} onChange={(e) => setBandId(e.target.value)} className={`${input} w-full`}>
            <option value="">Band…</option>
            {bands.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
            {!tour && <option value={TYPED}>Not signed up — type a name…</option>}
          </select>
          {typed && (
            <input
              aria-label="Band name"
              placeholder="Band name"
              maxLength={200}
              autoFocus
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              className={`${input} w-full`}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Start" value={rFrom} onChange={(e) => {
                setRFrom(e.target.value);
                if (tour) setRTo(plus(e.target.value, TOUR_MINUTES));
              }} className={input}>
              {TIMES.map((t) => (
                <option key={t} value={t}>
                  {clock(t)}
                </option>
              ))}
            </select>
            <span>to</span>
            <select aria-label="End" value={rTo} onChange={(e) => setRTo(e.target.value)} className={input}>
              {END_TIMES.map((t) => (
                <option key={t} value={t}>
                  {endClock(t)}
                </option>
              ))}
            </select>
          </div>
          <input
            placeholder="Note (optional — shown with the booking)"
            maxLength={2000}
            value={rNote}
            onChange={(e) => setRNote(e.target.value)}
            className={`${input} w-full`}
          />
          {typed ? (
            <p className="text-surface-ink/60">Holds the time on the calendar only: no email, no payment, not added to Bands.</p>
          ) : tour ? null : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-surface-ink/70">Payment</span>
              <select aria-label="Payment" value={paid} onChange={(e) => setPaid(e.target.value)} className={input}>
                {PAID.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          )}
          {typed ? null : past ? (
            <p className="text-surface-ink/60">A past {tour ? 'tour' : 'session'}: saved as a record, no email.</p>
          ) : (
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" className="accent-surface-ink size-4" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
              Email {bandName ?? 'the band'} the {tour ? 'tour ' : ''}confirmation (address, calendar file)
            </label>
          )}
          <button type="submit" disabled={adding} className={buttonClassName('primary', 's')}>
            {adding ? 'Adding…' : tour ? 'Add tour' : 'Add rehearsal'}
          </button>
          {addMsg && (
            <p role={addMsg.ok ? 'status' : 'alert'} className={addMsg.ok ? FORM.notice : FORM.error}>
              {addMsg.text}
            </p>
          )}
        </form>

      </aside>
    </>
  );
}
