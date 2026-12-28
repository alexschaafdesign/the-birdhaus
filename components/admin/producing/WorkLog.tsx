'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { METHODS, METHOD_LABELS, STREAM_INFO, hoursLabel, money, parseDollars, parseHours, type Method, type Stream, type Work } from '@/lib/producing/shared';
import { ADMIN_TABLE, ADMIN_TYPE, Button, Checkbox, FIELD_INLINE, StatusMark } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

// A project's logged sessions: "worked 4 hours on Dec 3, owes $200". Each is
// outstanding until it's marked paid; marking paid records one payment for the
// ticked sessions' total (Producing or Design income on that date). A $0 session is
// "no charge" and never outstanding.

function dateLabel(d: string) {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

const LINK_RED = 'text-data-caption-13 text-accent-red cursor-pointer underline underline-offset-4 hover:no-underline';

// Edit one logged session, in place of its row. A paid one shows its amount but
// doesn't change it: it's part of its payment's total.
function EditWork({ work, onClose }: { work: Work; onClose: () => void }) {
  const router = useRouter();
  const [date, setDate] = useState(work.workedOn);
  const [hours, setHours] = useState(String(work.hours));
  const [amount, setAmount] = useState(String(work.amountCents / 100));
  const [note, setNote] = useState(work.note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = work.paymentId !== null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const h = parseHours(hours);
    const cents = locked ? work.amountCents : parseDollars(amount);
    if (!h) return setError('Type the hours, like 3 or 2.5.');
    if (cents === null) return setError('Type what’s owed, like 150 (0 for no charge).');
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/admin/producing/work/${work.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workedOn: date, hours: h, amountCents: cents, note }),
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
        <input type="date" aria-label="Day worked" required value={date} onChange={(e) => setDate(e.target.value)} className={FIELD_INLINE} />
        <input inputMode="decimal" aria-label="Hours" placeholder="Hours" value={hours} onChange={(e) => setHours(e.target.value)} className={`${FIELD_INLINE} w-24`} />
        {locked ? (
          <span className="text-body-3">
            <span className="font-bold">{money(work.amountCents)}</span>, paid. To change it, remove the payment first.
          </span>
        ) : (
          <input inputMode="decimal" aria-label="Owed" placeholder="$ owed" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${FIELD_INLINE} w-32`} />
        )}
      </div>
      <input aria-label="Note" placeholder="Note (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={`${FIELD_INLINE} w-full`} />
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

export default function WorkLog({ stream, projectId, work, today }: { stream: Stream; projectId: number; work: Work[]; today: string }) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [hours, setHours] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState<Method>('venmo');
  const [payNote, setPayNote] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const isOpen = (w: Work) => w.paymentId === null && w.amountCents > 0;
  const open = work.filter(isOpen);
  const openCents = open.reduce((t, w) => t + w.amountCents, 0);
  const totalHours = work.reduce((t, w) => t + w.hours, 0);
  const pickedOpen = open.filter((w) => picked.includes(w.id));
  const pickedCents = pickedOpen.reduce((t, w) => t + w.amountCents, 0);

  // The last session's hourly rate, to offer as a default.
  const last = work.find((w) => w.amountCents > 0);
  const rate = last ? Math.round(last.amountCents / last.hours) : null;
  const h = parseHours(hours);
  const suggested = rate && h && amount.trim() === '' ? Math.round(rate * h) : null;
  const cents = parseDollars(amount);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!h) return setError('Type the hours, like 3 or 2.5.');
    if (cents === null) return setError('Type what’s owed, like 150 (0 for no charge).');
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/admin/producing/${projectId}/work`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workedOn: date, hours: h, amountCents: cents, note }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) return setError(d?.error ?? 'Didn’t save. Try again.');
    setHours('');
    setAmount('');
    setNote('');
    router.refresh();
  }

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (pickedOpen.length === 0) return;
    setPaying(true);
    setPayError(null);
    const res = await fetch(`/api/admin/producing/${projectId}/work/pay`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workIds: pickedOpen.map((w) => w.id), receivedOn: paidOn, method, note: payNote }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setPaying(false);
    if (!res?.ok) return setPayError(d?.error ?? 'Didn’t save. Try again.');
    setPicked([]);
    setPayNote('');
    router.refresh();
  }

  async function remove(w: Work) {
    if (!confirm(`Remove the ${dateLabel(w.workedOn)} session (${hoursLabel(w.hours)}, ${money(w.amountCents)})?`)) return;
    const res = await fetch(`/api/admin/producing/work/${w.id}`, { method: 'DELETE' }).catch(() => null);
    const d = await res?.json().catch(() => null);
    if (!res?.ok) setError(d?.error ?? 'Didn’t remove it. Try again.');
    router.refresh();
  }

  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="space-y-4">
      {work.length > 0 && (
        <p className="text-body-3">
          {work.length} session{work.length === 1 ? '' : 's'} · {hoursLabel(totalHours)}
          {openCents > 0 ? (
            <>
              {' · '}
              <span className="text-accent-red font-bold">{money(openCents)} outstanding</span> across {open.length}
            </>
          ) : (
            ' · all paid'
          )}
        </p>
      )}

      {work.length === 0 ? (
        <p className="text-body-3 text-surface-ink/60">No sessions logged yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={`${ADMIN_TABLE.table} min-w-[36rem]`}>
            <thead className={ADMIN_TABLE.head}>
              <tr>
                <th className={ADMIN_TABLE.th}>
                  <span className="sr-only">Pick to mark paid</span>
                </th>
                <th className={ADMIN_TABLE.th}>Date</th>
                <th className={`${ADMIN_TABLE.th} ${ADMIN_TABLE.num}`}>Hours</th>
                <th className={`${ADMIN_TABLE.th} ${ADMIN_TABLE.num}`}>Owed</th>
                <th className={ADMIN_TABLE.th}>Status</th>
                <th className={ADMIN_TABLE.th}>Note</th>
                <th className={ADMIN_TABLE.th}>
                  <span className="sr-only">Edit or remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {work.map((w) => editing === w.id ? (
                <tr key={w.id} className={ADMIN_TABLE.row}>
                  <td colSpan={7} className={ADMIN_TABLE.td}>
                    <EditWork work={w} onClose={() => setEditing(null)} />
                  </td>
                </tr>
              ) : (
                <tr key={w.id} className={ADMIN_TABLE.row}>
                  <td className={ADMIN_TABLE.td}>
                    {isOpen(w) && (
                      <Checkbox
                        label={<span className="sr-only">Mark the {dateLabel(w.workedOn)} session paid</span>}
                        checked={picked.includes(w.id)}
                        onChange={() => toggle(w.id)}
                      />
                    )}
                  </td>
                  <td className={`${ADMIN_TABLE.td} whitespace-nowrap`}>{dateLabel(w.workedOn)}</td>
                  <td className={`${ADMIN_TABLE.td} ${ADMIN_TABLE.num}`}>{hoursLabel(w.hours)}</td>
                  <td className={`${ADMIN_TABLE.td} ${ADMIN_TABLE.num} font-bold`}>{money(w.amountCents)}</td>
                  <td className={`${ADMIN_TABLE.td} whitespace-nowrap`}>
                    {w.paymentId !== null ? (
                      <StatusMark tone="ok">paid {w.paidOn ? dateLabel(w.paidOn) : ''}</StatusMark>
                    ) : w.amountCents === 0 ? (
                      <StatusMark tone="neutral">no charge</StatusMark>
                    ) : (
                      <StatusMark tone="problem">outstanding</StatusMark>
                    )}
                  </td>
                  <td className={`${ADMIN_TABLE.td} text-surface-ink/70`}>{w.note}</td>
                  <td className={`${ADMIN_TABLE.td} text-right whitespace-nowrap`}>
                    <button type="button" onClick={() => setEditing(w.id)} className={`${ADMIN_TYPE.link} text-data-caption-13`}>
                      Edit
                    </button>
                    {w.paymentId === null && (
                      <button type="button" onClick={() => remove(w)} className={`${LINK_RED} ml-4`}>
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {open.length > 0 && (
        <form onSubmit={pay} className="space-y-3 border border-surface-ink p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className={FORM.label}>Mark paid</span>
            <button
              type="button"
              onClick={() => setPicked(pickedOpen.length === open.length ? [] : open.map((w) => w.id))}
              className={`${ADMIN_TYPE.link} text-data-caption-13`}
            >
              {pickedOpen.length === open.length ? 'Untick all' : 'Tick all outstanding'}
            </button>
          </div>
          {pickedOpen.length === 0 ? (
            <p className="text-body-3 text-surface-ink/60">Tick the sessions this payment covers.</p>
          ) : (
            <>
              <p className="text-body-3">
                {pickedOpen.length} session{pickedOpen.length === 1 ? '' : 's'}: <span className="font-bold">{money(pickedCents)}</span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" aria-label="Date paid" value={paidOn} onChange={(e) => setPaidOn(e.target.value || today)} className={FIELD_INLINE} />
                <select aria-label="How it was paid" value={method} onChange={(e) => setMethod(e.target.value as Method)} className={FIELD_INLINE}>
                  {METHODS.map((m) => (
                    <option key={m} value={m}>
                      {METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="Note (optional)"
                  maxLength={500}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  className={`${FIELD_INLINE} min-w-48 flex-1`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <Button size="s" arrow={false} type="submit" disabled={paying}>
                  {paying ? 'Saving…' : `Record ${money(pickedCents)} paid`}
                </Button>
                {payError && (
                  <span role="alert" className={FORM.error}>
                    {payError}
                  </span>
                )}
              </div>
            </>
          )}
        </form>
      )}

      <form onSubmit={add} className="space-y-3 border border-surface-ink p-4">
        <span className={FORM.label}>Log a session</span>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" aria-label="Day worked" value={date} onChange={(e) => setDate(e.target.value || today)} className={FIELD_INLINE} />
          <input
            inputMode="decimal"
            aria-label="Hours"
            placeholder="Hours"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className={`${FIELD_INLINE} w-24`}
          />
          <input
            inputMode="decimal"
            aria-label="Owed"
            placeholder="$ owed"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${FIELD_INLINE} w-32`}
          />
          {suggested !== null && rate !== null && (
            <button type="button" onClick={() => setAmount(String(suggested / 100))} className={`${ADMIN_TYPE.link} text-data-caption-13`}>
              Use {money(suggested)} ({money(rate)}/hr, like last time)
            </button>
          )}
        </div>
        <input
          placeholder={`Note (optional), e.g. ${STREAM_INFO[stream].workNote}`}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={`${FIELD_INLINE} w-full`}
        />
        <div className="flex flex-wrap items-center gap-4">
          <Button size="s" arrow={false} type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Add session'}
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
