'use client';

import { useState } from 'react';
import type { DonationTier } from '@/lib/donation-tiers';

// "$20" — whole dollars drop the cents. (lib/donation-tiers has the server copy.)
function dollars(cents: number): string {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 });
}

// Basic RFC-ish format check.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Common typo TLDs -> the TLD the user almost certainly meant.
// Only endings that aren't real: .co and .ne are, so they're left alone.
const TLD_TYPOS: Record<string, string> = {
  con: 'com',
  cpm: 'com',
  ocm: 'com',
  cmo: 'com',
  comm: 'com',
  vom: 'com',
  xom: 'com',
  nett: 'net',
  orgg: 'org',
  ogr: 'org',
  rog: 'org',
  edi: 'edu',
};

// Returns an error message if the email is invalid, otherwise null.
function validateEmail(email: string): string | null {
  const trimmed = email.trim();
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

// The 2027 DS look for /shows/[id]: CommitMono, tokens, square corners, no
// shadows. (The old paper/VHS 'legacy' look went with Phase 3; the show page
// was its last user.)
const LOOK = {
  panel: 'border-surface-ink flex flex-col border-2 p-4 sm:p-6',
  title: 'text-header-4 mb-2 font-bold uppercase leading-[1.2]',
  intro: 'text-body-3 mb-5 leading-normal',
  demand: 'border-accent-red mb-4 border-2 p-3',
  demandTitle: 'text-accent-red text-body-3 mb-1 font-bold uppercase',
  success: 'border-surface-ink text-body-3 border-2 p-4 leading-normal',
  upsell: 'bg-surface-ink text-surface-paper p-5',
  upsellTitle: 'text-body-3 mb-1 font-bold uppercase',
  upsellText: 'text-body-3 mb-4 leading-normal opacity-80',
  upsellButton:
    'bg-surface-paper text-surface-ink ui-hover:bg-accent-red ui-hover:text-surface-paper inline-flex h-9.5 items-center px-4.5 text-body-3 font-bold transition-colors',
  label: 'text-data-overline-11 mb-1.5 block font-bold uppercase tracking-[--spacing(0.625)]',
  input:
    'bg-surface-paper border-surface-ink/40 focus:border-surface-ink text-body-3 w-full rounded-none border-2 px-3 py-2 focus:outline-none',
  inputBase: 'bg-surface-paper text-body-3 w-full rounded-none border-2 px-3 py-2 focus:outline-none',
  inputOk: 'border-surface-ink/40 focus:border-surface-ink',
  inputBad: 'border-accent-red focus:border-accent-red',
  fieldError: 'text-body-3 text-accent-red mt-1.5',
  checkbox: 'accent-surface-ink size-4',
  checkLabel: 'text-body-3',
  choice: 'border-surface-ink/40 flex cursor-pointer items-center gap-2.5 border-2 px-3 py-2',
  choiceOn: 'border-surface-ink bg-surface-paper-shade',
  total: 'text-body-3 mt-2 leading-normal',
  submit:
    'bg-surface-ink text-surface-paper ui-hover:bg-accent-red text-ui-button-15 h-13 w-full font-bold tracking-[--spacing(0.25)] transition-colors disabled:opacity-30',
  // Plain red text, no box (same as the account and contact forms).
  error: 'text-accent-red text-body-3 leading-normal',
} as const;

// Online donation, offered right in the form when the show sells Birdhaus
// Square tickets: pick a tier and the RSVP goes straight on to Square for the
// whole party (qty = guests), so the count can't drift between the two steps.
export type RsvpDonation = {
  // /shows/<slug>/checkout: mints a fresh Square link for ?tier=<cents>&qty=<n>.
  checkoutUrl: string;
  // /shows/<id>/tickets, for the "donate later" link after a door-pay RSVP.
  ticketsUrl: string;
  tiers: DonationTier[];
  // Most tickets one checkout may cover (10, or what's left under the cap).
  maxQty: number;
  // Set when more people have RSVP'd than there's room for (lib/high-demand):
  // the spots still open online. The form then says a free RSVP doesn't hold
  // a spot and an advance donation does.
  spotsLeft?: number | null;
};

const GUEST_OPTIONS = Array.from({ length: 10 }, (_, i) => String(i + 1));

export default function RSVPForm({
  showId,
  ticketUrl,
  donation,
}: {
  showId: number;
  // Legacy: a direct ticket link, offered after the RSVP. Unused when `donation` is set.
  ticketUrl?: string;
  donation?: RsvpDonation;
}) {
  const c = LOOK;
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    guests: '1',
    emailList: false,
  });
  // The chosen tier in cents; 0 = pay at the door.
  const [tier, setTier] = useState(0);
  // The party size that was submitted, for the success panel's links.
  const [submittedGuests, setSubmittedGuests] = useState(1);
  // Set when the RSVP saved and we're sending the browser on to Square.
  const [checkoutHref, setCheckoutHref] = useState<string | null>(null);

  const guests = Number(formData.guests);
  const offerTiers = donation && donation.tiers.length > 0 ? donation : null;
  const spotsLeft = offerTiers?.spotsLeft ?? null;
  const highDemand = spotsLeft !== null && spotsLeft > 0;
  const tooMany = Boolean(offerTiers && tier > 0 && guests > offerTiers.maxQty);
  // Honeypot — hidden from real users, only bots fill it. Sent to the server,
  // which silently drops any submission that has it set.
  const [website, setWebsite] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle');
  const [emailError, setEmailError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const error = validateEmail(formData.email);
    if (error) {
      setEmailError(error);
      return;
    }
    setEmailError(null);
    if (tooMany) return;

    setStatus('submitting');

    try {
      const response = await fetch('/api/rsvp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          showId,
          name: formData.name,
          email: formData.email,
          guests: formData.guests,
          emailList: formData.emailList,
          website,
        }),
      });

      if (!response.ok) throw new Error('RSVP submission failed');

      setSubmittedGuests(guests);
      setStatus('success');
      setFormData({ name: '', email: '', guests: '1', emailList: false });
      if (offerTiers && tier > 0) {
        // Same tab: a new window opened after an await is blocked as a popup.
        const href = `${offerTiers.checkoutUrl}?tier=${tier}&qty=${guests}`;
        setCheckoutHref(href);
        window.location.assign(href);
      }
    } catch (error) {
      setStatus('error');
    }
  };

  return (
    <div className={c.panel}>
      <h2 className={c.title}>RSVP for this show</h2>
      {highDemand && (
        <div className={c.demand} role="note">
          <p className={c.demandTitle}>More RSVPs than room</p>
          <p className="text-body-3 leading-normal">
            More people have RSVP&apos;d than we have room for. A free RSVP gets you the address but
            doesn&apos;t hold a spot. An advance donation does, and{' '}
            <strong>
              {spotsLeft} spot{spotsLeft === 1 ? ' is' : 's are'} still open online
            </strong>
            .
          </p>
        </div>
      )}
      <p className={c.intro}>
        RSVP below to get the venue address and show details emailed to you.
        {!offerTiers && ticketUrl && (
          <> After submitting, you&apos;ll have the option to <strong>donate online</strong> to guarantee your spot.</>
        )}
        {offerTiers && (
          <> Donate online now to guarantee your spot, or pay what you can at the door.</>
        )}
      </p>

      {status === 'success' && checkoutHref ? (
        <div className={c.success} role="status">
          <p className="font-bold">You&apos;re on the list.</p>
          <p className="mt-1">Taking you to Square to donate…</p>
          <a href={checkoutHref} className="mt-2 inline-block underline underline-offset-2">
            Not moving? Continue to Square →
          </a>
        </div>
      ) : status === 'success' ? (
        <div className="space-y-4">
          <div className={c.success}>
            Thanks for your RSVP! Check your email for the full details.
          </div>
          {(offerTiers || ticketUrl) && (
            <div className={c.upsell}>
              <p className={c.upsellTitle}>🎟 Want to guarantee your spot?</p>
              <p className={c.upsellText}>
                {highDemand
                  ? 'More people have RSVP’d than we have room for, so your RSVP alone doesn’t hold a spot. Donating online in advance means you’re in.'
                  : 'RSVPs are first-come, first-served and the venue is small. Donating online in advance means you’re in, no matter how packed it gets.'}
              </p>
              <a
                href={offerTiers ? `${offerTiers.ticketsUrl}?qty=${submittedGuests}` : ticketUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={c.upsellButton}
              >
                Donate →
              </a>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Honeypot: off-screen, not focusable, hidden from assistive tech. */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }}>
            <label htmlFor="website">Website</label>
            <input
              type="text"
              id="website"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="name" className={c.label}>
              Name
            </label>
            <input
              type="text"
              id="name"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className={c.input}
            />
          </div>

          <div>
            <label htmlFor="email" className={c.label}>
              Email
            </label>
            <input
              type="email"
              id="email"
              required
              value={formData.email}
              onChange={(e) => {
                setFormData({ ...formData, email: e.target.value });
                if (emailError) setEmailError(null);
              }}
              onBlur={(e) => {
                if (e.target.value.trim()) setEmailError(validateEmail(e.target.value));
              }}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? 'rsvp-email-error' : undefined}
              className={`${c.inputBase} ${emailError ? c.inputBad : c.inputOk}`}
            />
            {emailError && (
              <p id="rsvp-email-error" className={c.fieldError} role="alert">
                {emailError}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="guests" className={c.label}>
              Number of guests (including you)
            </label>
            <select
              id="guests"
              value={formData.guests}
              onChange={(e) => setFormData({ ...formData, guests: e.target.value })}
              className={c.input}
            >
              {GUEST_OPTIONS.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          {offerTiers && (
            <fieldset>
              <legend className={c.label}>Donate online now?</legend>
              <div className="flex flex-col gap-1.5">
                <label className={`${c.choice} ${tier === 0 ? c.choiceOn : ''}`}>
                  <input
                    type="radio"
                    name="tier"
                    checked={tier === 0}
                    onChange={() => setTier(0)}
                    className={c.checkbox}
                  />
                  <span className="text-body-3">
                    {highDemand
                      ? 'No, I’ll pay what I can at the door (if there’s still room)'
                      : 'No, I’ll pay what I can at the door'}
                  </span>
                </label>
                {offerTiers.tiers.map((t) => (
                  <label key={t.amountCents} className={`${c.choice} ${tier === t.amountCents ? c.choiceOn : ''}`}>
                    <input
                      type="radio"
                      name="tier"
                      checked={tier === t.amountCents}
                      onChange={() => setTier(t.amountCents)}
                      className={c.checkbox}
                    />
                    <span className="text-body-3">
                      <strong>{dollars(t.amountCents)}</strong> each
                      {t.name && t.name !== dollars(t.amountCents) && (
                        <span className="text-surface-ink/60"> · {t.name}</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
              {tier > 0 &&
                (tooMany ? (
                  <p className={c.fieldError} role="alert">
                    Only {offerTiers.maxQty} spot{offerTiers.maxQty === 1 ? '' : 's'} left online. Lower the
                    number of guests to {offerTiers.maxQty}, or pay what you can at the door.
                  </p>
                ) : (
                  <p className={c.total}>
                    {guests} × {dollars(tier)} = <strong>{dollars(tier * guests)}</strong>. You&apos;ll pay on
                    Square next, one donation for your whole party.
                  </p>
                ))}
            </fieldset>
          )}

          <div className="flex items-center gap-2.5">
            <input
              type="checkbox"
              id="emailList"
              checked={formData.emailList}
              onChange={(e) => setFormData({ ...formData, emailList: e.target.checked })}
              className={c.checkbox}
            />
            <label htmlFor="emailList" className={c.checkLabel}>
              Add me to the email list for future shows
            </label>
          </div>

          <button
            type="submit"
            disabled={status === 'submitting' || tooMany}
            className={c.submit}
          >
            {status === 'submitting'
              ? 'Submitting...'
              : offerTiers && tier > 0
                ? `RSVP & donate ${dollars(tier * guests)} →`
                : 'Submit RSVP'}
          </button>

          {status === 'error' && (
            <p className={c.error} role="alert">
              Something went wrong. Please try again.
            </p>
          )}
        </form>
      )}
    </div>
  );
}