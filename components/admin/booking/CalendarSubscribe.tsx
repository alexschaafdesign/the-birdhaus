'use client';

import { useState } from 'react';
import { buttonClassName } from '@/components/admin/ui';

// Subscribe-in-Apple-Calendar control. By default the master Calendar feed, on
// both the Calendar and Booking pages (same feed, same link); with
// feed="shows", the public shows feed, which has its own link. The URLs are
// secrets (see lib/booking-feed.ts), so they stay tucked behind a toggle.
const FEEDS = {
  master: {
    button: '📅 Subscribe',
    blurb:
      'Everything on the master Calendar — shows, booking notes and open dates, rehearsals, blocks — refreshed hourly. Anyone with this link can see it, so keep it private.',
    resetPath: '/api/admin/booking/calendar-feed',
  },
  shows: {
    button: '📅 Public shows only',
    blurb:
      'Announced shows only, doors to 11pm, refreshed hourly. No drafts, private shows, rehearsals or blocks. A show with no doors time is left out. This link is separate from the master Calendar’s.',
    resetPath: '/api/admin/calendar/shows-feed',
  },
};

export default function CalendarSubscribe({ initialUrl, feed = 'master' }: { initialUrl: string; feed?: keyof typeof FEEDS }) {
  const { button, blurb, resetPath } = FEEDS[feed];
  const [url, setUrl] = useState(initialUrl);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const webcalUrl = url.replace(/^https?:\/\//, 'webcal://');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Couldn’t copy — select the link and copy it by hand.');
    }
  }

  async function reset() {
    if (!window.confirm('Make a new link? Calendars subscribed to the current one stop updating until you re-subscribe.')) {
      return;
    }
    setResetting(true);
    setError(null);
    const res = await fetch(resetPath, { method: 'POST' }).catch(() => null);
    if (res?.ok) setUrl((await res.json()).url);
    else setError('Failed to reset the link.');
    setResetting(false);
  }

  return (
    // The shows button sits left of the master one, so on a phone its panel
    // hangs off their shared (relative) wrapper instead, to stay on screen.
    <div className={`${feed === 'shows' ? 'sm:relative' : 'relative'} ml-auto`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className={buttonClassName(open ? 'primary' : 'secondary', 's')}
      >
        {button}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] space-y-3  border border-surface-ink bg-surface-paper p-4 text-body-3 ">
          <p className="text-surface-ink/80">{blurb}</p>
          <a
            href={webcalUrl}
            className="block  border border-surface-ink px-3 py-2 text-center text-surface-ink hover:bg-surface-paper-shade"
          >
            Open in Apple Calendar
          </a>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={url}
              onFocus={(e) => e.target.select()}
              aria-label="Calendar feed URL"
              className="min-w-0 flex-1  border border-surface-ink bg-transparent px-2 py-1  text-data-caption-13 text-surface-ink/80"
            />
            <button
              onClick={copy}
              className="cursor-pointer border border-surface-ink px-2 py-1 text-data-caption-13 hover:bg-surface-paper-shade"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="text-data-caption-13 text-surface-ink/60">
            On iPhone: Settings → Calendar → Accounts → Add Account → Other → Add Subscribed Calendar, then paste the link.
          </p>
          <button
            onClick={reset}
            disabled={resetting}
            className="text-data-caption-13 text-surface-ink/60 underline hover:text-accent-red disabled:opacity-40"
          >
            {resetting ? 'Resetting…' : 'Reset link'}
          </button>
          {error && <p className="text-data-caption-13 text-accent-red">{error}</p>}
        </div>
      )}
    </div>
  );
}
