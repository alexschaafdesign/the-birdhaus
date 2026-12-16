// The From header on the app's emails: the address comes from the environment,
// the name from here, so every inbox shows the same sender. Any name set in the
// environment ("RSVPs <rsvp@…>") is replaced. Undefined when the variable isn't set.

export const EMAIL_SENDER_NAME = 'the Birdhaus';

export function emailFrom(
  variable: 'RESEND_FROM_EMAIL' | 'RESEND_ADVANCE_FROM_EMAIL' = 'RESEND_FROM_EMAIL'
): string | undefined {
  const value = process.env[variable]?.trim();
  if (!value) return undefined;
  const address = /<([^<>]+)>\s*$/.exec(value)?.[1].trim() ?? value;
  return `${EMAIL_SENDER_NAME} <${address}>`;
}
