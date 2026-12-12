'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { RateCard } from '@/lib/rehearsal/settings';
import { estimateLine } from '@/lib/rehearsal/estimate';
import { ADMIN_TYPE, buttonClassName } from '@/components/admin/ui';
import { FORM } from '@/components/night/form';

// The rate card: shown on /rehearsal and in the invite, as soft "usual rate"
// lines, and as the price of a session for bands that pay online first.

const label = FORM.label;
const input = FORM.field;

function dollars(cents: number): string {
  return (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
}

function toCents(raw: string): number | null {
  const t = raw.trim().replace(/^\$/, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

type PkgRow = { hours: string; price: string };

export default function RatesEditor({ initial }: { initial: RateCard }) {
  const router = useRouter();
  const [hourly, setHourly] = useState(dollars(initial.rateHourlyCents));
  const [pkgs, setPkgs] = useState<PkgRow[]>(
    initial.ratePackages.map((p) => ({ hours: String(p.minutes / 60), price: dollars(p.cents) })),
  );
  const [regular, setRegular] = useState(initial.rateRegularText);
  const [flexible, setFlexible] = useState(initial.rateFlexibleText);
  const [estimates, setEstimates] = useState(initial.estimatesEnabled);
  const [prepayNew, setPrepayNew] = useState(initial.prepayNewBands);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  // What the form would save, or an error to show.
  function card(): RateCard | string {
    const h = toCents(hourly);
    if (h === null) return 'Hourly rate: a dollar amount, like 20.';
    const ratePackages = [];
    for (const p of pkgs) {
      if (!p.hours.trim() && !p.price.trim()) continue;
      const minutes = Math.round(Number(p.hours) * 60);
      const cents = toCents(p.price);
      if (!Number.isFinite(minutes) || minutes < 30 || minutes % 30 !== 0) return 'Package lengths are hours, in halves (3, 4.5…).';
      if (cents === null) return 'Package prices: a dollar amount, like 50.';
      ratePackages.push({ minutes, cents });
    }
    return {
      rateHourlyCents: h,
      ratePackages,
      rateRegularText: regular,
      rateFlexibleText: flexible,
      estimatesEnabled: estimates,
      prepayNewBands: prepayNew,
    };
  }

  async function save() {
    const body = card();
    if (typeof body === 'string') {
      setError(body);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/rehearsal/rates', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? `Save failed (${res.status})`);
      setSavedAt(new Date().toLocaleTimeString());
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  const preview = card();

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className={label}>Hourly rate (dollars)</span>
            <input value={hourly} onChange={(e) => setHourly(e.target.value)} inputMode="decimal" className={`${input} max-w-32`} />
          </label>
          <div className="space-y-1.5">
            <span className={label}>Packages</span>
            {pkgs.map((p, i) => (
              <div key={i} className="flex items-center gap-2 text-body-3">
                <input
                  aria-label="Package hours"
                  value={p.hours}
                  onChange={(e) => setPkgs(pkgs.map((x, j) => (j === i ? { ...x, hours: e.target.value } : x)))}
                  inputMode="decimal"
                  className={`${input} max-w-20`}
                />
                <span className="text-surface-ink/60">hours for $</span>
                <input
                  aria-label="Package price"
                  value={p.price}
                  onChange={(e) => setPkgs(pkgs.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))}
                  inputMode="decimal"
                  className={`${input} max-w-24`}
                />
                <button
                  type="button"
                  onClick={() => setPkgs(pkgs.filter((_, j) => j !== i))}
                  className="text-data-caption-13 text-accent-red cursor-pointer underline underline-offset-4 hover:no-underline disabled:opacity-40"
                >
                  Remove
                </button>
              </div>
            ))}
            {pkgs.length < 8 && (
              <button
                type="button"
                onClick={() => setPkgs([...pkgs, { hours: '', price: '' }])}
                className={`text-data-caption-13 ${ADMIN_TYPE.link}`}
              >
                + Add a package
              </button>
            )}
          </div>
          <label className="text-body-3 flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="accent-surface-ink size-4" checked={estimates} onChange={(e) => setEstimates(e.target.checked)} />
            Show a soft &ldquo;usual rate&rdquo; line on the review sheet and to you
          </label>
          <label className="text-body-3 flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="accent-surface-ink size-4" checked={prepayNew} onChange={(e) => setPrepayNew(e.target.checked)} />
            New bands pay online before each session (change it per band on the band&apos;s page)
          </label>
        </div>
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className={label}>Regular deal</span>
            <textarea value={regular} onChange={(e) => setRegular(e.target.value)} maxLength={500} rows={2} className={input} />
          </label>
          <label className="block space-y-1.5">
            <span className={label}>Flexible line</span>
            <textarea value={flexible} onChange={(e) => setFlexible(e.target.value)} maxLength={1000} rows={3} className={input} />
          </label>
        </div>
      </div>

      {typeof preview !== 'string' && (
        <p className="text-data-caption-13 text-surface-ink/60">
          Estimates: {[60, 120, 180, 240, 360].map((m) => estimateLine(m, preview).replace('Usual rate for ', '')).join(' · ')}.
          Cheapest mix of packages and hourly, per session; repeating bookings pay the same.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className={buttonClassName('primary', 's')}
        >
          {saving ? 'Saving…' : 'Save rates'}
        </button>
        {savedAt && <span className="text-body-3 text-surface-ink/60">Saved at {savedAt}</span>}
        {error && <span role="alert" className={FORM.error}>{error}</span>}
      </div>
    </div>
  );
}
