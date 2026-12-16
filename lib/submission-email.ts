// "New show request" alert to the admin, sent when the Contact page's Show
// requests form lands a row in submissions. Replaces the email the old Google
// Apps Script used to send before show requests moved to /api/show-request.

import { getResendClient } from './email';
import { emailFrom } from './email-sender';
import { emailButton, emailDetails, emailDocument, emailP, emailTextFooter, escapeEmail } from './email-layout';
import { SITE_URL } from './site';
import { BILL_PREFERENCE_LABELS, FORMAT_LABELS, type BillPreference, type SubmissionFormat } from './submissions';

export interface SubmissionEmailData {
  bandName: string;
  contactName: string | null;
  email: string;
  social: string | null;
  vibe: string | null;
  availabilityText: string;
  billPreference: BillPreference | null;
  formats: SubmissionFormat[];
  billLineup: string | null;
  comments: string | null;
}

function notifyTo(): string {
  return process.env.ADMIN_NOTIFY_EMAIL || 'alex@thebirdhaus.org';
}

export async function sendSubmissionEmail(d: SubmissionEmailData): Promise<void> {
  const from = emailFrom();
  if (!from) throw new Error('RESEND_FROM_EMAIL is not set');

  const rows: Array<[string, string | null]> = [
    ['Band', d.bandName],
    ['Contact', d.contactName],
    ['Email', d.email],
    ['Socials', d.social],
    ['Sound', d.vibe],
    ['Format', d.formats.length ? d.formats.map((f) => FORMAT_LABELS[f]).join(', ') : null],
    ['Dates', d.availabilityText],
    ['Bill', d.billPreference ? BILL_PREFERENCE_LABELS[d.billPreference] : null],
    ['Lineup', d.billLineup],
    ['Comments', d.comments],
  ];
  const filled = rows.filter((r): r is [string, string] => Boolean(r[1]));
  const adminUrl = `${SITE_URL}/admin/submissions`;
  const subject = `Show request: ${d.bandName}`;

  const html = emailDocument({
    variant: 'admin',
    body:
      emailP(`<strong>New show request</strong>`) +
      emailDetails(filled.map(([k, v]) => [k, escapeEmail(v).replace(/\n/g, '<br>')])) +
      emailButton(adminUrl, 'Open Submissions'),
  });
  const text =
    `New show request\n\n` +
    filled.map(([k, v]) => `${k}: ${v}`).join('\n') +
    `\n\n${adminUrl}` +
    emailTextFooter('admin');

  const { error } = await getResendClient('show-request-alert').emails.send({
    from,
    to: notifyTo(),
    replyTo: d.email,
    subject,
    html,
    text,
  });
  if (error) throw new Error(`Resend send failed: ${JSON.stringify(error)}`);
}
