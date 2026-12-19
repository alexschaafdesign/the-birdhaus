'use client';

import { useState } from 'react';
import { ButtonArrow, buttonClassName } from '@/components/ui/Button';
import { FORM } from '@/components/night/form';

function dollars(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 });
}

// One donation tier on /tickets: a quantity and a button that shows the total
// ("$20 × 2 = $40"), so a wrong count is obvious before Square. A GET <form>
// (not next/link) so the checkout route isn't prefetched: each submit mints a
// fresh Square link. Square's own page has no quantity field, so it's set here.
export function TierCheckoutForm({
  action,
  name,
  amountCents,
  maxQty,
  defaultQty,
  rsvpRef,
  door = false,
}: {
  action: string;
  name: string;
  amountCents: number;
  maxQty: number;
  // The party size the buyer RSVP'd with (from ?qty=), else 1.
  defaultQty: number;
  // Signed RSVP reference from an emailed link (lib/rsvp-ref), sent on to checkout.
  rsvpRef?: string;
  // Door mode (lib/door-mode): carried on to checkout, and Square opens in the
  // same tab — quicker on a phone.
  door?: boolean;
}) {
  const [qty, setQty] = useState(Math.min(Math.max(1, defaultQty), maxQty));

  return (
    <form
      action={action}
      method="GET"
      {...(door ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-4"
    >
      <input type="hidden" name="tier" value={amountCents} />
      {door && <input type="hidden" name="door" value="1" />}
      {rsvpRef && <input type="hidden" name="r" value={rsvpRef} />}
      <span className="text-ui-nav-item-14 min-w-0 leading-[1.3] font-bold tracking-[--spacing(0.25)] uppercase">
        {name}
        <span className="text-surface-ink/60 block font-normal normal-case">{dollars(amountCents)} each</span>
      </span>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="text-data-overline-11 font-bold tracking-[--spacing(0.625)] uppercase">Qty</span>
          <select
            name="qty"
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
            aria-label={`Quantity for ${name}`}
            className={`${FORM.field} w-auto py-1.5 font-bold`}
          >
            {Array.from({ length: maxQty }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={`${buttonClassName('primary', 's')} cursor-pointer`}>
          {qty > 1 ? `${qty} × ${dollars(amountCents)} = ${dollars(amountCents * qty)}` : dollars(amountCents)}
          <ButtonArrow size="s" />
        </button>
      </div>
    </form>
  );
}
