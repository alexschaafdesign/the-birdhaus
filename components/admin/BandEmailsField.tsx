'use client';

import { useEffect, useRef, type ClipboardEvent } from 'react';
import { FORM } from '@/components/night/form';
import { joinBandEmails, splitBandEmails } from '@/lib/band-emails';

// A band's contact emails, one input per address. The value is the stored
// comma-separated string (lib/band-emails); an empty row is a trailing comma in
// it, so parents clean it with splitBandEmails before comparing or saving.
export default function BandEmailsField({
  value,
  onChange,
  placeholder = 'band@example.com',
  label = 'Contact email',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  // Accessible name for the inputs.
  label?: string;
}) {
  const rows = value.split(',').map((r) => r.trim());
  const listRef = useRef<HTMLDivElement>(null);
  const focusLast = useRef(false);

  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    const inputs = listRef.current?.querySelectorAll('input');
    inputs?.[inputs.length - 1]?.focus();
  }, [rows.length]);

  function setRows(next: string[]) {
    onChange(joinBandEmails(next));
  }

  // Pasting "a@x.com, b@y.com" fills a row for each.
  function handlePaste(e: ClipboardEvent, index: number) {
    const pasted = splitBandEmails(e.clipboardData.getData('text'));
    if (pasted.length < 2) return;
    e.preventDefault();
    const others = rows.filter((r, i) => i !== index && r);
    setRows(splitBandEmails(joinBandEmails([...others, ...pasted])));
  }

  return (
    <div ref={listRef} className="space-y-2">
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="email"
            value={row}
            onChange={(e) => setRows(rows.map((r, j) => (j === i ? e.target.value : r)))}
            onPaste={(e) => handlePaste(e, i)}
            placeholder={i === 0 ? placeholder : 'Another email'}
            className={`${FORM.field} w-full min-w-0`}
            aria-label={i === 0 ? label : `${label} ${i + 1}`}
          />
          {rows.length > 1 && (
            <button
              type="button"
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
              aria-label={`Remove ${row || `email ${i + 1}`}`}
              className="cursor-pointer px-1 text-body-3 text-surface-ink/40 hover:text-accent-red"
            >
              ×
            </button>
          )}
        </div>
      ))}
      {rows.every(Boolean) && (
        <button
          type="button"
          onClick={() => {
            focusLast.current = true;
            setRows([...rows, '']);
          }}
          className="cursor-pointer text-data-caption-13 text-surface-ink/70 underline underline-offset-2 hover:text-accent-red"
        >
          + Add another email
        </button>
      )}
    </div>
  );
}
