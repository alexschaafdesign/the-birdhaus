'use client';

import { FORM } from '@/components/night/form';
import { BIRDHAUS_ADDRESS, STANDARD_SUBJECT, standardBody, type ConfirmationKind } from '@/lib/confirmation-starter';
import { buttonClassName } from './ui';

const PLACEHOLDERS: Record<ConfirmationKind, string> = {
  rsvp: '{name} {show} {date} {doors} {music} {flyer} {donate button}',
  donation: '{amount} {show} {date} {doors} {music} {your spot is} {show button}',
};

// One confirmation email in the show form: the standard one, or the show's own
// subject and full text, which starts out as a copy of the standard one.
export default function ConfirmationEmailEditor({
  kind,
  subject,
  body,
  starter,
  onChange,
}: {
  kind: ConfirmationKind;
  subject: string;
  // Null = the standard email.
  body: string | null;
  starter: Parameters<typeof standardBody>[1];
  onChange: (next: { subject: string; body: string | null }) => void;
}) {
  const title = kind === 'rsvp' ? 'RSVP email' : 'Donation email';
  const id = `show-${kind}-email`;

  if (body === null) {
    return (
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className="text-body-3">{title}: standard</span>
        <button
          type="button"
          onClick={() => onChange({ subject: STANDARD_SUBJECT[kind], body: standardBody(kind, starter) })}
          className={buttonClassName('secondary', 's')}
        >
          Write your own
        </button>
      </div>
    );
  }

  return (
    <fieldset className="mb-5 border border-surface-ink p-4">
      <legend className="px-1 text-body-3 font-bold">{title}</legend>
      <label htmlFor={`${id}-subject`} className={FORM.label}>Subject</label>
      <input
        id={`${id}-subject`}
        type="text"
        value={subject}
        onChange={(e) => onChange({ subject: e.target.value, body })}
        className={`${FORM.field} mb-3 w-full`}
      />
      <label htmlFor={`${id}-body`} className={FORM.label}>Message</label>
      <textarea
        id={`${id}-body`}
        rows={22}
        value={body}
        onChange={(e) => onChange({ subject, body: e.target.value })}
        className={`${FORM.field} w-full`}
      />
      {!body.trim() ? (
        <p className="mt-1 text-body-3">This is empty, so people will get the standard email.</p>
      ) : (
        !body.includes(BIRDHAUS_ADDRESS) && (
          <p className="mt-1 text-body-3 text-accent-red">This email doesn&apos;t include the address ({BIRDHAUS_ADDRESS}).</p>
        )
      )}
      <p className="mt-1 max-w-prose text-data-caption-13 text-surface-ink/60">
        These fill in by themselves: {PLACEHOLDERS[kind]}. Use **two stars** for bold, and start a line with a dash for
        a list.
      </p>
      <button
        type="button"
        onClick={() => {
          if (confirm(`Go back to the standard ${title}? Your text here will be removed.`)) onChange({ subject: '', body: null });
        }}
        className={`${buttonClassName('secondary', 's')} mt-3`}
      >
        Use the standard email
      </button>
    </fieldset>
  );
}
