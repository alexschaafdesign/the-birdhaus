'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { net, sumLines, totalExpenses, totalIncome } from '@/lib/budget/actuals';
import { payoutPerShowCents, planByMonth, type Plan } from '@/lib/budget/plan';
import { ADMIN_TYPE, Button, FIELD_INLINE, Field, Input, Notice, Textarea } from '@/components/admin/ui';

// Money → Budget → Edit plan. Amounts are typed in dollars and sent as cents;
// the year's totals underneath update as you type.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type MoneyKey = 'avgDoorCents' | 'avgCoolerCents' | 'houseCutCents' | 'soundCents' | 'suppliesCents' | 'sessionCents';
type PctKey = 'artistSplitPct' | 'feePct';
type CountKey = 'showsByMonth' | 'sessionsByMonth';

function toDollars(cents: number) {
  return (cents / 100).toFixed(cents % 100 === 0 ? 0 : 2);
}

function parseCents(raw: string): number | null {
  const t = raw.trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

function dollars(cents: number) {
  const abs = Math.round(Math.abs(cents) / 100).toLocaleString('en-US');
  return cents < 0 ? `($${abs})` : `$${abs}`;
}

export default function PlanForm({
  initial,
  saved,
  booked,
  lockedAt,
}: {
  initial: Plan;
  saved: boolean;
  booked: { shows: number[]; sessions: number[] };
  lockedAt: string | null; // e.g. "Jan 1, 2027" when the budget is locked
}) {
  const router = useRouter();
  const [plan, setPlan] = useState(initial);
  const [money, setMoney] = useState<Record<MoneyKey, string>>({
    avgDoorCents: toDollars(initial.avgDoorCents),
    avgCoolerCents: toDollars(initial.avgCoolerCents),
    houseCutCents: toDollars(initial.houseCutCents),
    soundCents: toDollars(initial.soundCents),
    suppliesCents: toDollars(initial.suppliesCents),
    sessionCents: toDollars(initial.sessionCents),
  });
  const [pcts, setPcts] = useState<Record<PctKey, string>>({
    artistSplitPct: String(initial.artistSplitPct),
    feePct: String(initial.feePct),
  });
  const [producing, setProducing] = useState<string[]>(initial.producingByMonth.map((c) => (c ? toDollars(c) : '')));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bad = (k: MoneyKey) => parseCents(money[k]) === null;
  const badPct = (k: PctKey) => {
    const n = Number(pcts[k]);
    return pcts[k].trim() === '' || !Number.isFinite(n) || n < 0 || n > 100;
  };

  function setMoneyField(k: MoneyKey, raw: string) {
    setMoney((m) => ({ ...m, [k]: raw }));
    const c = parseCents(raw);
    if (c !== null) setPlan((p) => ({ ...p, [k]: c }));
  }

  function setPctField(k: PctKey, raw: string) {
    setPcts((m) => ({ ...m, [k]: raw }));
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n)) setPlan((p) => ({ ...p, [k]: n }));
  }

  const producingBad = (raw: string) => raw.trim() !== '' && parseCents(raw) === null;

  function setProducingMonth(i: number, raw: string) {
    setProducing((list) => list.map((v, j) => (j === i ? raw : v)));
    const c = raw.trim() === '' ? 0 : parseCents(raw);
    if (c !== null) setPlan((p) => ({ ...p, producingByMonth: p.producingByMonth.map((v, j) => (j === i ? c : v)) }));
  }

  function setCount(k: CountKey, i: number, raw: string) {
    const n = Math.max(0, Math.min(100, Math.floor(Number(raw) || 0)));
    setPlan((p) => ({ ...p, [k]: p[k].map((v, j) => (j === i ? n : v)) }));
  }

  const year = useMemo(() => sumLines(planByMonth(plan)), [plan]);

  const invalid =
    (Object.keys(money) as MoneyKey[]).some(bad) || (Object.keys(pcts) as PctKey[]).some(badPct) || producing.some(producingBad);

  async function put(): Promise<boolean> {
    const res = await fetch('/api/admin/budget', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(plan),
    }).catch(() => null);
    if (!res?.ok) {
      setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Couldn’t save.');
      return false;
    }
    return true;
  }

  async function save() {
    setSaving(true);
    setError(null);
    const ok = await put();
    setSaving(false);
    if (!ok) return;
    router.push(`/admin/budget?year=${plan.year}`);
    router.refresh();
  }

  // Lock (or re-lock) saves first, so the frozen budget is exactly what's on screen.
  async function lock(on: boolean) {
    const question = on
      ? lockedAt
        ? `Replace the budget locked on ${lockedAt} with these numbers?`
        : `Lock these numbers as the ${plan.year} budget? Actuals will be compared against them from now on; later edits here only change the forecast.`
      : `Unlock the ${plan.year} budget? The Budget page will compare against the live plan again until you lock it.`;
    if (!confirm(question)) return;
    setSaving(true);
    setError(null);
    if (on && !(await put())) return setSaving(false);
    const res = await fetch('/api/admin/budget/lock', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ year: plan.year, lock: on }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) return setError('Couldn’t change the lock. Try again.');
    router.push(`/admin/budget?year=${plan.year}`);
    router.refresh();
  }

  const moneyField = (k: MoneyKey, label: string, hint?: string) => (
    <Field label={label} hint={hint} error={bad(k) ? 'A dollar amount, like 370 or 61.50.' : undefined}>
      <Input inputMode="decimal" value={money[k]} invalid={bad(k)} onChange={(e) => setMoneyField(k, e.target.value)} className="mt-1.5" />
    </Field>
  );
  const pctField = (k: PctKey, label: string, hint?: string) => (
    <Field label={label} hint={hint} error={badPct(k) ? 'A percentage, 0–100.' : undefined}>
      <Input inputMode="decimal" value={pcts[k]} invalid={badPct(k)} onChange={(e) => setPctField(k, e.target.value)} className="mt-1.5" />
    </Field>
  );

  const countsRow = (k: CountKey, label: string, bookedCounts: number[]) => (
    <tr className="border-surface-ink/20 border-b">
      <th scope="row" className="py-2 pr-3 text-left font-bold whitespace-nowrap">
        {label}
        <button
          type="button"
          onClick={() => setPlan((p) => ({ ...p, [k]: p[k].map((v, i) => Math.max(v, bookedCounts[i])) }))}
          className={`${ADMIN_TYPE.link} text-data-caption-13 block font-normal`}
        >
          Raise to booked
        </button>
      </th>
      {plan[k].map((v, i) => (
        <td key={i} className="px-1 py-2 align-top">
          <input
            type="number"
            min={0}
            max={100}
            aria-label={`${label}, ${MONTHS[i]}`}
            value={v}
            onChange={(e) => setCount(k, i, e.target.value)}
            className={`${FIELD_INLINE} w-16 px-2 text-right tabular-nums`}
          />
          <span title="On the calendar" className={`text-data-caption-13 mt-1 block text-right ${bookedCounts[i] > v ? 'text-accent-red font-bold' : 'text-surface-ink/60'}`}>
            {bookedCounts[i]}
          </span>
        </td>
      ))}
      <td className="py-2 pl-3 text-right align-top font-bold tabular-nums">{plan[k].reduce((a, b) => a + b, 0)}</td>
    </tr>
  );

  const perShow = payoutPerShowCents(plan);

  return (
    <div className="space-y-8">
      {!saved && <Notice>No plan for {plan.year} yet. These numbers are a starting point; nothing is saved until you save.</Notice>}
      {lockedAt && (
        <Notice>
          The {plan.year} budget was locked on {lockedAt}. Changes here update the forecast, not the budget actuals are measured against.
        </Notice>
      )}

      <fieldset className="min-w-0 space-y-4 border border-surface-ink p-4">
        <legend className={`${ADMIN_TYPE.overline} px-1`}>Per show</legend>
        <div className="grid items-end gap-4 sm:grid-cols-3">
          {moneyField('avgDoorCents', 'Average door (gross)', 'Before the band split')}
          {moneyField('avgCoolerCents', 'Average cooler / donations')}
          {moneyField('soundCents', 'Sound engineer')}
          {moneyField('suppliesCents', 'Supplies / other', 'Photographer, door person, snacks, beer, ads')}
          {moneyField('houseCutCents', 'House cut before the split')}
          {pctField('artistSplitPct', 'Artist share after the cut (%)')}
        </div>
        <p className={ADMIN_TYPE.meta}>
          An average show pays the bands {dollars(perShow)} and leaves the house {dollars(plan.avgDoorCents - perShow)} of the door.
        </p>
      </fieldset>

      <fieldset className="min-w-0 space-y-4 border border-surface-ink p-4">
        <legend className={`${ADMIN_TYPE.overline} px-1`}>Rehearsal and fees</legend>
        <div className="grid items-end gap-4 sm:grid-cols-3">
          {moneyField('sessionCents', 'Average per rehearsal session')}
          {pctField('feePct', 'Processing fees (% of door + cooler)', '2026 came to about 2.2%; cash pays none')}
        </div>
      </fieldset>

      <fieldset className="min-w-0 space-y-3 border border-surface-ink p-4">
        <legend className={`${ADMIN_TYPE.overline} px-1`}>How many, each month</legend>
        <p className={ADMIN_TYPE.meta}>The small number under each month is what&apos;s on the calendar now; it turns red when more is booked than planned.</p>
        <div className="overflow-x-auto">
          <table className="text-body-3 border-collapse">
            <thead>
              <tr className="border-b-2 border-surface-ink">
                <th />
                {MONTHS.map((m) => (
                  <th key={m} className={`${ADMIN_TYPE.overline} px-1 py-2 text-right`}>
                    {m}
                  </th>
                ))}
                <th className={`${ADMIN_TYPE.overline} py-2 pl-3 text-right`}>Year</th>
              </tr>
            </thead>
            <tbody>
              {countsRow('showsByMonth', 'Shows', booked.shows)}
              {countsRow('sessionsByMonth', 'Rehearsal sessions', booked.sessions)}
            </tbody>
          </table>
        </div>
      </fieldset>

      <fieldset className="min-w-0 space-y-3 border border-surface-ink p-4">
        <legend className={`${ADMIN_TYPE.overline} px-1`}>Recording / producing income, each month</legend>
        <p className={ADMIN_TYPE.meta}>
          What you expect to be paid for producing work in each month, in dollars. Actuals come from the payments on Money → Producing.{' '}
          <button
            type="button"
            onClick={() => producing.forEach((_, i) => setProducingMonth(i, producing[0]))}
            className={ADMIN_TYPE.link}
          >
            Copy January to every month
          </button>
        </p>
        <div className="overflow-x-auto">
          <table className="text-body-3 border-collapse">
            <thead>
              <tr className="border-b-2 border-surface-ink">
                {MONTHS.map((m) => (
                  <th key={m} className={`${ADMIN_TYPE.overline} px-1 py-2 text-right`}>
                    {m}
                  </th>
                ))}
                <th className={`${ADMIN_TYPE.overline} py-2 pl-3 text-right`}>Year</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                {producing.map((v, i) => (
                  <td key={i} className="px-1 py-2">
                    <input
                      inputMode="decimal"
                      aria-label={`Producing income, ${MONTHS[i]}`}
                      aria-invalid={producingBad(v) || undefined}
                      placeholder="0"
                      value={v}
                      onChange={(e) => setProducingMonth(i, e.target.value)}
                      className={`${FIELD_INLINE} w-20 px-2 text-right tabular-nums ${producingBad(v) ? 'border-accent-red' : ''}`}
                    />
                  </td>
                ))}
                <td className="py-2 pl-3 text-right font-bold tabular-nums">{dollars(plan.producingByMonth.reduce((a, b) => a + b, 0))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </fieldset>

      <Field label="Notes" hint="Anything behind these numbers">
        <Textarea value={plan.notes} maxLength={4000} onChange={(e) => setPlan((p) => ({ ...p, notes: e.target.value }))} className="mt-1.5 min-h-24" />
      </Field>

      <section className="grid gap-4 sm:grid-cols-3">
        {(
          [
            ['Planned income', totalIncome(year)],
            ['Planned operating costs', totalExpenses(year)],
            ['Planned net', net(year)],
          ] as const
        ).map(([label, cents]) => (
          <div key={label} className="border border-surface-ink px-4 py-3">
            <p className={`${ADMIN_TYPE.overline} text-surface-ink/60`}>{label}</p>
            <p className={`text-header-3 font-bold tabular-nums ${cents < 0 ? 'text-accent-red' : ''}`}>{dollars(cents)}</p>
          </div>
        ))}
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <Button size="s" arrow={false} onClick={save} disabled={saving || invalid}>
          {saving ? 'Saving…' : lockedAt ? 'Save the forecast' : `Save the ${plan.year} plan`}
        </Button>
        <Button size="s" variant="secondary" arrow={false} onClick={() => lock(true)} disabled={saving || invalid}>
          {lockedAt ? 'Re-lock the budget with these numbers' : `Save and lock as the ${plan.year} budget`}
        </Button>
        {lockedAt && (
          <button type="button" onClick={() => lock(false)} disabled={saving} className={`${ADMIN_TYPE.link} text-body-3`}>
            Unlock
          </button>
        )}
        {error && (
          <span role="alert" className="text-accent-red text-body-3 font-bold">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}
