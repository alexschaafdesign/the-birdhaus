// A band can have more than one contact email. They're kept in the one text
// column (bands.contact_email, and the advance_recipients.email snapshot) as a
// comma-separated list, "a@x.com, b@y.com", which also pastes straight into a
// To: line. A single address is stored exactly as it always was. No imports:
// client components use this too.

// Deliberately loose, same shape lib/advance-email.ts normalizeEmailList takes.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

// Splits on commas, semicolons and line breaks, unwraps "Name <a@x.com>", and
// drops blanks and repeats (case-insensitively, first casing wins).
export function splitBandEmails(value: string | null | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of (value ?? '').split(/[,;\r\n]+/)) {
    const email = (part.match(/<([^>]*)>/)?.[1] ?? part).trim();
    const key = email.toLowerCase();
    if (!email || seen.has(key)) continue;
    seen.add(key);
    out.push(email);
  }
  return out;
}

// The stored form. '' when there are none.
export function joinBandEmails(emails: string[]): string {
  return emails.join(', ');
}

// For the API routes: the value to store, or the first entry that isn't an
// email address, so a typo is reported rather than quietly dropped.
export function parseBandEmailsInput(value: unknown): { value: string | null } | { invalid: string } {
  const emails = splitBandEmails(typeof value === 'string' ? value : '');
  const invalid = emails.find((e) => !EMAIL_SHAPE.test(e));
  if (invalid !== undefined) return { invalid };
  return { value: joinBandEmails(emails) || null };
}
