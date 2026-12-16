'use client';

import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import AvailabilityPicker from '@/components/AvailabilityPicker';
import { FORM } from '@/components/night/form';
import {
  FORMAT_LABELS,
  SUBMISSION_FORMATS,
  parseAvailability,
  type AvailabilityEntry,
  type BillPreference,
  type SubmissionFormat,
} from '@/lib/submissions';

// The About/Contact page's form, with a "Show requests" / "General contact"
// toggle.
//
// Show requests post to /api/show-request, which saves them to `submissions`
// so they land on the admin Submissions board. That's a database write only
// (nothing leaves the app), so it runs the same on staging, against staging's
// database.
//
// General messages post to the venue's Google Apps Script endpoint (the
// response isn't read; a network failure shows the fallback address).
// `logOnly` (staging, previews, local dev) posts to /api/staging/outbox
// instead, which logs and sends nothing.

const CONTACT_URL = 'https://script.google.com/macros/s/AKfycbyqjkeA5Ik4w6pTpB9ZbZ-J0X8R3g6Zi0MAhlkEOBWTjZ2ncFmXH6AUH2IN5dqutsDPpA/exec';
const LOG_ONLY_URL = '/api/staging/outbox';
const SHOW_REQUEST_URL = '/api/show-request';

// Basic RFC-ish format check.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Common typo TLDs -> the TLD the user almost certainly meant.
// Only endings that aren't real: .co and .ne are, so they're left alone.
const TLD_TYPOS: Record<string, string> = {
  con: 'com', cpm: 'com', ocm: 'com', cmo: 'com', comm: 'com',
  vom: 'com', xom: 'com', nett: 'net',
  orgg: 'org', ogr: 'org', rog: 'org', edi: 'edu',
};

function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Enter your email.';
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  const tld = trimmed.split('.').pop()?.toLowerCase() ?? '';
  if (TLD_TYPOS[tld]) {
    const suggested = trimmed.replace(new RegExp(`\\.${tld}$`, 'i'), `.${TLD_TYPOS[tld]}`);
    return `Did you mean "${suggested}"?`;
  }
  return null;
}

// True when every date row is filled in (a range also needs from <= to).
function entriesComplete(entries: AvailabilityEntry[]): boolean {
  return entries.every(e =>
    e.type === 'date' ? Boolean(e.value) : Boolean(e.from && e.to && e.from <= e.to)
  );
}

const FIELD = FORM.field;
const CHECK =
  'accent-surface-ink focus-visible:outline-accent-red size-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2';
const CHECK_ROW = 'text-body-3 flex w-fit cursor-pointer items-center gap-2';
const LABEL = FORM.label;
const FALLBACK_ERROR = 'Something went wrong — try emailing us directly at alex@thebirdhaus.org';

// Field name -> what's wrong with it.
type Errors = Record<string, string | undefined>;

// Inline errors for one form. The forms are noValidate, so these replace the
// browser's one-at-a-time bubbles. `prefix` is the form's element id prefix.
function useFieldErrors(prefix: string) {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});

  const errorId = (field: string) => `${prefix}-${field}-error`;

  function setError(field: string, text: string | null) {
    setErrors(prev => ((prev[field] ?? null) === text ? prev : { ...prev, [field]: text ?? undefined }));
  }

  // Shows every error at once and takes them to the first one on the page.
  // Returns true when there are none.
  function check(found: Errors): boolean {
    // Flushed so the messages are on the page before we look for the first.
    flushSync(() => setErrors(found));
    const message = formRef.current?.querySelector<HTMLElement>('[data-field-error]');
    if (!message) return true;

    const owner = formRef.current?.querySelector<HTMLElement>(`[aria-describedby="${message.id}"]`);
    // For a group, focus an empty date if that's the problem, else its first choice.
    const control = owner?.matches('fieldset')
      ? [...owner.querySelectorAll<HTMLInputElement>('input[type="date"]')].find(i => !i.value) ??
        owner.querySelector<HTMLElement>('input')
      : owner;
    control?.focus({ preventScroll: true });
    // Scroll to the message, not the control: the date list can be taller than
    // the screen. Centered, so the label and field above it show too.
    message.scrollIntoView({
      block: 'center',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    return false;
  }

  // Props for a text input or textarea.
  const fieldProps = (field: string) => ({
    'aria-invalid': errors[field] ? true : undefined,
    'aria-describedby': errors[field] ? errorId(field) : undefined,
    className: errors[field] ? FORM.fieldInvalid : FIELD,
  });
  // Props for a fieldset.
  const groupProps = (field: string) => ({
    'aria-describedby': errors[field] ? errorId(field) : undefined,
  });
  const errorFor = (field: string) =>
    errors[field] ? (
      <p id={errorId(field)} data-field-error className={FORM.fieldError} role="alert">
        {errors[field]}
      </p>
    ) : null;

  return { formRef, setError, check, fieldProps, groupProps, errorFor };
}

type Tab = 'show' | 'general';

// The Show requests form's heading. Change it when the season you're booking
// changes.
const SEASON_HEADING = 'Booking January–March 2027';

const BILL_CHOICES: [BillPreference, string][] = [
  ['building', 'We could put a bill together'],
  ['joining', 'Add us to an existing bill'],
  ['either', 'Either works'],
];

type Status = 'idle' | 'sending' | 'error';

const TABS: [Tab, string][] = [
  ['show', 'Show requests'],
  ['general', 'General contact'],
];

export function ContactForm({
  logOnly,
  openDates = [],
  children,
}: {
  logOnly: boolean;
  openDates?: string[];
  children?: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>('show');
  // Once either form sends, the intro (children), toggle and forms give way to
  // just the thank-you.
  const [sent, setSent] = useState<Tab | null>(null);

  if (sent) {
    return (
      <p className="text-body-1 max-w-xl" role="status">
        {sent === 'show'
          ? 'Thanks! Got your request. We\u2019ll be in touch by email about dates.'
          : 'Thanks for reaching out! We\u2019ll get back to you as soon as we can.'}
      </p>
    );
  }

  return (
    <>
      {children}
      <div className="flex max-w-xl flex-col gap-6">
        <div role="group" aria-label="What are you writing about?" className="border-surface-ink flex w-fit border">
          {TABS.map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(key)}
                className={`text-ui-nav-item-14 focus-visible:outline-accent-red cursor-pointer px-4 py-2 tracking-[--spacing(0.25)] uppercase focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  active
                    ? 'bg-surface-ink text-surface-paper'
                    : 'hover:bg-surface-paper-shade'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Both stay mounted so switching tabs keeps what's been typed. */}
        <div hidden={tab !== 'show'}>
          <ShowRequestForm onSent={() => setSent('show')} openDates={openDates} />
        </div>
        <div hidden={tab !== 'general'}>
          <GeneralForm logOnly={logOnly} onSent={() => setSent('general')} />
        </div>
      </div>
    </>
  );
}

// Month name for a "YYYY-MM-DD", built from its parts so it can't slip a day
// across time zones.
function monthLabel(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// A toggle chip: a visually hidden checkbox inside an outlined label that
// fills with ink when on.
function Chip({ on, onToggle, children }: { on: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <label
      className={`text-body-3 has-[:focus-visible]:outline-accent-red cursor-pointer border px-3 py-1.5 select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 ${
        on
          ? 'bg-surface-ink text-surface-paper border-surface-ink'
          : 'border-surface-ink hover:bg-surface-paper-shade'
      }`}
    >
      <input type="checkbox" className="sr-only" checked={on} onChange={onToggle} />
      {children}
    </label>
  );
}

// The Booking calendar's open dates as toggle chips, grouped by month.
function OpenDatePicker({
  dates,
  picked,
  onToggle,
}: {
  dates: string[];
  picked: Set<string>;
  onToggle: (date: string) => void;
}) {
  const months: Array<[string, string[]]> = [];
  for (const date of dates) {
    const label = monthLabel(date);
    const last = months[months.length - 1];
    if (last && last[0] === label) last[1].push(date);
    else months.push([label, [date]]);
  }

  return (
    <div className="flex flex-col gap-3">
      {months.map(([label, monthDates]) => (
        <div key={label}>
          <p className="text-data-caption-13 text-surface-ink/60 mb-1.5">{label}</p>
          <div className="flex flex-wrap gap-2">
            {monthDates.map(date => (
              <Chip key={date} on={picked.has(date)} onToggle={() => onToggle(date)}>
                {dayLabel(date)}
              </Chip>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// Show requests, ordered band → dates → you. Picked open dates go in as plain
// dates ahead of the band's own entries, so the admin board reads and filters
// them like any other.
function ShowRequestForm({ onSent, openDates }: { onSent: () => void; openDates: string[] }) {
  const empty = {
    bandName: '', social: '', vibe: '', billLineup: '', contactName: '', email: '', comments: '',
  };
  const [sr, setSr] = useState(empty);
  const [formats, setFormats] = useState<Set<SubmissionFormat>>(new Set());
  const [bill, setBill] = useState<BillPreference | ''>('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // Dates: neither section open means "no specific dates in mind".
  const [fromList, setFromList] = useState(false);
  const [ownDates, setOwnDates] = useState(false);
  // Honeypot: hidden from real users; the API silently drops filled submissions.
  const [website, setWebsite] = useState('');
  const [availability, setAvailability] = useState<AvailabilityEntry[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const { formRef, setError, check, fieldProps, groupProps, errorFor } = useFieldErrors('sr');

  const allPicked = openDates.length > 0 && openDates.every(d => picked.has(d));

  function togglePicked(date: string) {
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
    setError('dates', null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Only the sections they've opened count; closing one keeps its picks in
    // case they reopen it, but doesn't send them.
    const listDates = fromList ? [...picked].sort() : [];
    const parsed = ownDates ? parseAvailability(availability) : [];

    const found: Errors = {};
    if (!sr.bandName.trim()) found.band = 'Enter your band or artist name.';
    if (formats.size === 0) found.formats = 'Pick solo, full band, or both.';
    if (!bill) found.bill = 'Pick one of these.';
    if (!parsed || !entriesComplete(parsed)) {
      found.dates = 'Fill in every date field, or remove incomplete ones.';
    } else if ((fromList || ownDates) && listDates.length === 0 && parsed.length === 0) {
      found.dates = 'Pick at least one date, or choose “No specific dates in mind.”';
    }
    if (!sr.contactName.trim()) found.name = 'Enter your name.';
    found.email = validateEmail(sr.email) ?? undefined;

    // `!parsed` is already a dates error; it's here for the type.
    if (!check(found) || !parsed) return;
    setStatus('sending');

    const pickedEntries: AvailabilityEntry[] = listDates.map(value => ({ type: 'date', value }));

    try {
      const res = await fetch(SHOW_REQUEST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...sr,
          billLineup: bill === 'joining' ? '' : sr.billLineup,
          formats: [...formats],
          billPreference: bill || null,
          availability: [...pickedEntries, ...parsed],
          website,
        }),
      });
      if (!res.ok) throw new Error('Request failed');
      onSent();
    } catch {
      setStatus('error');
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <div>
        <h2 className="text-header-4 font-bold">
          {SEASON_HEADING}
        </h2>
        <p className="text-body-3 mt-1 leading-normal">
          Tell us about your project and which dates work. Shows are all ages with donation at
          the door.
        </p>
      </div>

      {/* Honeypot: off-screen, not focusable, hidden from assistive tech. */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}>
        <label htmlFor="sr-website">Website</label>
        <input
          type="text"
          id="sr-website"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={e => setWebsite(e.target.value)}
        />
      </div>

      <div>
        <label htmlFor="sr-band" className={LABEL}>
          Band / artist name
        </label>
        <input
          id="sr-band"
          type="text"
          required
          value={sr.bandName}
          onChange={e => {
            setSr(p => ({ ...p, bandName: e.target.value }));
            setError('band', null);
          }}
          {...fieldProps('band')}
        />
        {errorFor('band')}
      </div>
      <div>
        <label htmlFor="sr-social" className={LABEL}>
          Where can we hear you?
        </label>
        <input
          id="sr-social"
          type="text"
          placeholder="Bandcamp, Spotify, Instagram…"
          value={sr.social}
          onChange={e => setSr(p => ({ ...p, social: e.target.value }))}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor="sr-vibe" className={LABEL}>
          Genre / what&apos;s your vibe
        </label>
        <input
          id="sr-vibe"
          type="text"
          placeholder="e.g. dreamy punk, ambient country, chaotic jazz..."
          value={sr.vibe}
          onChange={e => setSr(p => ({ ...p, vibe: e.target.value }))}
          className={FIELD}
        />
      </div>
      <fieldset {...groupProps('formats')}>
        <legend className={LABEL}>Solo or full band</legend>
        <p className={FORM.hint}>Pick both if you can do either.</p>
        <div className="flex flex-wrap gap-2">
          {SUBMISSION_FORMATS.map(f => (
            <Chip
              key={f}
              on={formats.has(f)}
              onToggle={() => {
                setFormats(prev => {
                  const next = new Set(prev);
                  if (next.has(f)) next.delete(f);
                  else next.add(f);
                  return next;
                });
                setError('formats', null);
              }}
            >
              {FORMAT_LABELS[f]}
            </Chip>
          ))}
        </div>
        {errorFor('formats')}
      </fieldset>

      <fieldset {...groupProps('bill')}>
        <legend className={LABEL}>The bill</legend>
        <div className="flex flex-col gap-2">
          {BILL_CHOICES.map(([value, label]) => (
            <label key={value} className={CHECK_ROW}>
              <input
                type="radio"
                name="bill"
                required
                value={value}
                checked={bill === value}
                onChange={() => {
                  setBill(value);
                  setError('bill', null);
                }}
                className={CHECK}
              />
              {label}
            </label>
          ))}
        </div>
        {errorFor('bill')}
        {(bill === 'building' || bill === 'either') && (
          <div className="mt-4">
            <label htmlFor="sr-lineup" className={LABEL}>
              Who&apos;d be on it?
            </label>
            <p className={FORM.hint}>Optional. Other bands you&apos;d bring, if you know.</p>
            <textarea
              id="sr-lineup"
              rows={2}
              value={sr.billLineup}
              onChange={e => setSr(p => ({ ...p, billLineup: e.target.value }))}
              className={`${FIELD} resize-none`}
            />
          </div>
        )}
      </fieldset>

      <fieldset {...groupProps('dates')}>
        <legend className={LABEL}>Dates</legend>
        <p className={FORM.hint}>
          Not set in stone: if a different day suits your bill better, we can work with that.
        </p>
        <div className="flex flex-col gap-3">
          <label className={CHECK_ROW}>
            <input
              type="checkbox"
              checked={!fromList && !ownDates}
              onChange={() => {
                setFromList(false);
                setOwnDates(false);
                setError('dates', null);
              }}
              className={CHECK}
            />
            No specific dates in mind
          </label>

          {openDates.length > 0 && (
            <div>
              <label className={CHECK_ROW}>
                <input
                  type="checkbox"
                  checked={fromList}
                  onChange={() => {
                    setFromList(v => !v);
                    setError('dates', null);
                  }}
                  aria-controls="sr-open-dates"
                  className={CHECK}
                />
                Select from our open dates
              </label>
              {fromList && (
                <div id="sr-open-dates" className="border-surface-ink/30 mt-3 ml-2 border-l pl-4">
                  <label className={`${CHECK_ROW} mb-3`}>
                    <input
                      type="checkbox"
                      checked={allPicked}
                      onChange={() => {
                        setPicked(allPicked ? new Set() : new Set(openDates));
                        setError('dates', null);
                      }}
                      className={CHECK}
                    />
                    Any of these work
                  </label>
                  <OpenDatePicker dates={openDates} picked={picked} onToggle={togglePicked} />
                </div>
              )}
            </div>
          )}

          <div>
            <label className={CHECK_ROW}>
              <input
                type="checkbox"
                checked={ownDates}
                onChange={() => {
                  const next = !ownDates;
                  setOwnDates(next);
                  // Opening it with nothing yet starts a date row to fill in.
                  if (next && availability.length === 0) setAvailability([{ type: 'date', value: '' }]);
                  setError('dates', null);
                }}
                aria-controls="sr-own-dates"
                className={CHECK}
              />
              Pick your own dates
            </label>
            {ownDates && (
              <div id="sr-own-dates" className="border-surface-ink/30 mt-3 ml-2 border-l pl-4">
                <AvailabilityPicker
                  entries={availability}
                  onChange={next => {
                    setAvailability(next);
                    setError('dates', null);
                  }}
                  inputClassName={`${FIELD} w-44`}
                  size="md"
                />
              </div>
            )}
          </div>
        </div>
        {errorFor('dates')}
      </fieldset>

      <div>
        <label htmlFor="sr-name" className={LABEL}>
          Your name
        </label>
        <input
          id="sr-name"
          type="text"
          required
          autoComplete="name"
          value={sr.contactName}
          onChange={e => {
            setSr(p => ({ ...p, contactName: e.target.value }));
            setError('name', null);
          }}
          {...fieldProps('name')}
        />
        {errorFor('name')}
      </div>
      <div>
        <label htmlFor="sr-email" className={LABEL}>
          Your email
        </label>
        <input
          id="sr-email"
          type="email"
          required
          autoComplete="email"
          value={sr.email}
          onChange={e => {
            setSr(p => ({ ...p, email: e.target.value }));
            setError('email', null);
          }}
          onBlur={e => {
            // Not on the way to a button: the message would push Submit out from
            // under the click. Submitting checks it anyway.
            if (e.relatedTarget instanceof HTMLButtonElement) return;
            if (e.target.value.trim()) setError('email', validateEmail(e.target.value));
          }}
          {...fieldProps('email')}
        />
        {errorFor('email')}
      </div>
      <div>
        <label htmlFor="sr-comments" className={LABEL}>
          Anything else
        </label>
        <textarea
          id="sr-comments"
          rows={4}
          placeholder="Specific needs or dreams etc!"
          value={sr.comments}
          onChange={e => setSr(p => ({ ...p, comments: e.target.value }))}
          className={`${FIELD} resize-none`}
        />
      </div>
      {status === 'error' && (
        <p className={FORM.error} role="alert">
          {FALLBACK_ERROR}
        </p>
      )}
      <button type="submit" disabled={status === 'sending'} className={FORM.secondary}>
        {status === 'sending' ? 'Sending…' : 'Submit'}
      </button>
    </form>
  );
}

function GeneralForm({ logOnly, onSent }: { logOnly: boolean; onSent: () => void }) {
  const [ct, setCt] = useState({ name: '', email: '', message: '' });
  const [status, setStatus] = useState<Status>('idle');
  const { formRef, setError, check, fieldProps, errorFor } = useFieldErrors('contact');
  const messageProps = fieldProps('message');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const ok = check({
      name: ct.name.trim() ? undefined : 'Enter your name.',
      email: validateEmail(ct.email) ?? undefined,
      message: ct.message.trim() ? undefined : 'Write a message.',
    });
    if (!ok) return;
    setStatus('sending');
    try {
      await fetch(logOnly ? LOG_ONLY_URL : CONTACT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ action: 'contact', ...ct }).toString(),
      });
      onSent();
    } catch {
      setStatus('error');
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
      <div>
        <label htmlFor="contact-name" className={LABEL}>
          Name
        </label>
        <input
          id="contact-name"
          type="text"
          required
          autoComplete="name"
          value={ct.name}
          onChange={e => {
            setCt(p => ({ ...p, name: e.target.value }));
            setError('name', null);
          }}
          {...fieldProps('name')}
        />
        {errorFor('name')}
      </div>
      <div>
        <label htmlFor="contact-email" className={LABEL}>
          Email
        </label>
        <input
          id="contact-email"
          type="email"
          required
          autoComplete="email"
          value={ct.email}
          onChange={e => {
            setCt(p => ({ ...p, email: e.target.value }));
            setError('email', null);
          }}
          onBlur={e => {
            // Not on the way to a button: the message would push Submit out from
            // under the click. Submitting checks it anyway.
            if (e.relatedTarget instanceof HTMLButtonElement) return;
            if (e.target.value.trim()) setError('email', validateEmail(e.target.value));
          }}
          {...fieldProps('email')}
        />
        {errorFor('email')}
      </div>
      <div>
        <label htmlFor="contact-message" className={LABEL}>
          Message
        </label>
        <textarea
          id="contact-message"
          required
          rows={5}
          value={ct.message}
          onChange={e => {
            setCt(p => ({ ...p, message: e.target.value }));
            setError('message', null);
          }}
          {...messageProps}
          className={`${messageProps.className} resize-none`}
        />
        {errorFor('message')}
      </div>
      {status === 'error' && (
        <p className={FORM.error} role="alert">
          {FALLBACK_ERROR}
        </p>
      )}
      <button type="submit" disabled={status === 'sending'} className={FORM.secondary}>
        {status === 'sending' ? 'Sending…' : 'Send'}
      </button>
    </form>
  );
}
