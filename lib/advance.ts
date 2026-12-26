import { sql } from './db';
import { joinBandEmails, splitBandEmails } from './band-emails';
import { uploadFileToR2, ADVANCE_ATTACHMENTS_FOLDER } from './r2';
import { getConfirmedSoundEngineer } from './sound-engineers';
import { getOrCreateShareToken } from './share-token';
import { SITE_URL } from './site';
import {
  DEFAULT_ADVANCE_SUBJECT,
  DEFAULT_ADVANCE_BODY,
  type AdvanceTemplateVars,
  renderAdvanceEmail,
  sendAdvanceEmail,
  generateReplyToken,
  showAdvanceUrl,
  formatAdvanceDate,
  formatLineup,
  formatScheduleBlock,
  formatCallout,
  renderReplyHtml,
  extractEmailAddress,
  DEFAULT_PAY_MARKDOWN,
  normalizeEmailList,
  type ScheduleRow,
} from './advance-email';
import { getAdvanceWatchers } from './advance-watchers';
import { timesFromSchedule } from './schedule-board';

export type { ScheduleRow } from './advance-email';

// Server-side data access for advance templates. For now there's a single
// "default" template (the boilerplate Alex edits in Settings); the schema
// (migration 030) already allows multiple, so this can grow into per-template
// selection later without a migration.
export interface AdvanceTemplate {
  id: number;
  name: string;
  subject: string;
  body: string;
  updatedAt: string;
}

interface AdvanceTemplateRow {
  id: number;
  name: string;
  subject: string;
  body: string;
  updated_at: string;
}

function rowToTemplate(row: AdvanceTemplateRow): AdvanceTemplate {
  return {
    id: Number(row.id),
    name: row.name,
    subject: row.subject,
    body: row.body,
    updatedAt: row.updated_at,
  };
}

// Returns the single default template, lazily seeding it from the canonical
// text in lib/advance-email.ts the first time it's read (so there's no separate
// seed step to remember). The `where not exists` guard plus the is_default
// partial unique index (migration 030) keep this idempotent.
export async function getDefaultAdvanceTemplate(): Promise<AdvanceTemplate> {
  await sql`
    insert into advance_templates (name, subject, body, is_default)
    select 'Default', ${DEFAULT_ADVANCE_SUBJECT}, ${DEFAULT_ADVANCE_BODY}, true
    where not exists (select 1 from advance_templates where is_default)
  `;
  const [row] = await sql<AdvanceTemplateRow[]>`
    select id, name, subject, body, updated_at::text as updated_at
    from advance_templates
    where is_default
    limit 1
  `;
  return rowToTemplate(row);
}

// Updates the default template's subject/body. Seeds first so an update before
// any read still has a row to write.
export async function updateDefaultAdvanceTemplate(input: {
  subject: string;
  body: string;
}): Promise<AdvanceTemplate> {
  await getDefaultAdvanceTemplate();
  const [row] = await sql<AdvanceTemplateRow[]>`
    update advance_templates
    set subject = ${input.subject}, body = ${input.body}, updated_at = now()
    where is_default
    returning id, name, subject, body, updated_at::text as updated_at
  `;
  return rowToTemplate(row);
}

// ---------------------------------------------------------------------------
// Per-show advance (compose / send). The "vars" a user edits per show are the
// free-text placeholders below; lineup / show_url / show_date are derived from
// the show itself and never stored.
// ---------------------------------------------------------------------------

// The intro line ({{intro}}) is fixed rather than per-show — it's always this.
// Substituted into the template like any other var so the boilerplate body
// doesn't need to change; just no longer editable per show.
const ADVANCE_INTRO = 'Looking forward to this show woohoo!';

// The editable subset persisted in show_advances.vars (migration 034).
export interface SavedAdvanceVars {
  schedule: ScheduleRow[];
  soundcheck_notes: string;
  sound_engineer: string;
  // Per-show override for the template's PAY section. Blank = use the standard
  // door deal from the template; set = replace just this show's pay text.
  pay: string;
}

const EMPTY_VARS: SavedAdvanceVars = {
  schedule: [],
  soundcheck_notes: '',
  sound_engineer: '',
  pay: '',
};

// Coerces stored/request schedule into structured rows. Handles both the new
// shape (array of {time,label}) and the legacy free-text string (one row per
// line, "time — label"), so drafts saved before the structured editor still
// load — no migration needed since vars is jsonb. Fully-blank rows are dropped.
function normalizeSchedule(input: unknown): ScheduleRow[] {
  if (Array.isArray(input)) {
    return input
      .map((r) => {
        const o = (r ?? {}) as Record<string, unknown>;
        return {
          time: typeof o.time === 'string' ? o.time : '',
          label: typeof o.label === 'string' ? o.label : '',
        };
      })
      .filter((r) => r.time.trim() || r.label.trim());
  }
  if (typeof input === 'string') {
    return input
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const m = line.match(/^(.*?\S)\s+[—–-]\s+(.*)$/);
        return m ? { time: m[1], label: m[2] } : { time: '', label: line };
      });
  }
  return [];
}

// Accepts arbitrary input (jsonb from the DB, or a request body) and returns a
// clean SavedAdvanceVars with only known fields, defaulting the rest.
export function normalizeAdvanceVars(input: unknown): SavedAdvanceVars {
  const v = (input ?? {}) as Record<string, unknown>;
  const str = (x: unknown) => (typeof x === 'string' ? x : '');
  return {
    schedule: normalizeSchedule(v.schedule),
    soundcheck_notes: str(v.soundcheck_notes),
    sound_engineer: str(v.sound_engineer),
    pay: str(v.pay),
  };
}

// Ad-hoc recipient emails on an advance that aren't tied to a band or the
// confirmed sound engineer (promoter, venue, tour manager, …). Same cleaning as
// any other email list (the impl moved to advance-email.ts so the watchers lib
// can share it without a circular import).
export const normalizeExtraEmails = normalizeEmailList;

// The saved Portal schedule rows for a show (show_advances.vars.schedule), or []
// if no advance draft exists yet. Lets the TV board's "prefill from Portal
// schedule" reuse the actual times entered on the portal instead of a template.
export async function getSavedScheduleRows(showId: number): Promise<ScheduleRow[]> {
  const [row] = await sql<Array<{ vars: unknown }>>`
    select vars from show_advances where show_id = ${showId}
  `;
  if (!row) return [];
  return normalizeAdvanceVars(row.vars).schedule;
}

export interface AdvanceRecipient {
  bandId: number;
  name: string;
  // Every contact address the band gave; empty when there are none.
  emails: string[];
  // Private payout handle (Venmo, etc.), editable inline on the Advance tab so
  // it's on hand at settlement. Admin-only — never leaves the Birdhaus admin.
  paymentMethod: string | null;
}

// A file a band attached to a reply (stage plot / input list), re-hosted in R2.
export interface AdvanceAttachment {
  id: number;
  messageId: number;
  filename: string | null;
  contentType: string | null;
  sizeBytes: number | null;
  url: string;
}

export interface AdvanceThreadMessage {
  id: number;
  bandId: number | null;
  direction: 'outbound' | 'inbound';
  fromEmail: string | null;
  toEmails: string[];
  subject: string | null;
  bodyHtml: string | null;
  bodyText: string | null;
  attachments: AdvanceAttachment[];
  createdAt: string;
}

export interface ShowAdvanceState {
  showId: number;
  show: { title: string; date: string | null; slug: string; soundEngineerName: string };
  recipients: AdvanceRecipient[];
  // The confirmed sound engineer, looped onto the advance as a recipient. null
  // when the show has no confirmed engineer; email null until one is set.
  soundEngineer: { id: number; name: string; email: string | null } | null;
  // Ad-hoc recipient emails, not tied to a band or the engineer. Saved with the
  // draft and included on every send / reply to the thread.
  extraEmails: string[];
  vars: SavedAdvanceVars;
  // The standard door/pay deal (DEFAULT_PAY_MARKDOWN), so the UI can pre-fill a
  // per-show override (vars.pay) from it. Pay now lives on the /hub portal, not
  // in the advance email — the override, when set, replaces the standard text there.
  standardPay: string;
  status: 'none' | 'draft' | 'sent';
  sentAt: string | null;
  preview: { subject: string; html: string };
  messages: AdvanceThreadMessage[];
  // The band/crew portal URL (/hub/<token>) — surfaced in the panel header so
  // the portal is one click/copy away while advancing. Empty if the show is gone.
  hubUrl: string;
}

interface ShowForAdvanceRow {
  title: string;
  date: string | null;
  slug: string;
  catalogue_id: string;
  announced: boolean;
  sound_engineer_name: string | null;
}

// Loads the minimal show fields the advance needs. The sound engineer defaults
// to whoever is confirmed on the show (show_sound_engineers), falling back to
// the staffing note on the show itself (shows.sound_engineer_name, migration 018).
async function loadShowForAdvance(showId: number): Promise<ShowForAdvanceRow | null> {
  const [row] = await sql<ShowForAdvanceRow[]>`
    select
      s.title,
      s.date::text as date,
      s.slug,
      s.catalogue_id,
      s.announced,
      coalesce(
        (select se.name
         from show_sound_engineers sse
         join sound_engineers se on se.id = sse.sound_engineer_id
         where sse.show_id = s.id and sse.status = 'confirmed'
         limit 1),
        s.sound_engineer_name
      ) as sound_engineer_name
    from shows s
    where s.id = ${showId}
  `;
  return row ?? null;
}

// The lineup that should receive the advance: bands on the show, excluding any
// marked excluded (migration 029), in stage order.
async function loadRecipients(showId: number): Promise<AdvanceRecipient[]> {
  const rows = await sql<
    Array<{ band_id: number; name: string; contact_email: string | null; payment_method: string | null }>
  >`
    select b.id as band_id, b.name, b.contact_email, b.payment_method
    from show_bands sb
    join bands b on b.id = sb.band_id
    where sb.show_id = ${showId} and not sb.excluded
    order by sb.sort_order
  `;
  return rows.map((r) => ({
    bandId: Number(r.band_id),
    name: r.name,
    emails: splitBandEmails(r.contact_email),
    paymentMethod: r.payment_method?.trim() || null,
  }));
}

// Assembles the full AdvanceTemplateVars (derived + saved) used for rendering.
function buildTemplateVars(
  show: ShowForAdvanceRow,
  recipients: AdvanceRecipient[],
  saved: SavedAdvanceVars,
  hubUrl: string
): AdvanceTemplateVars {
  return {
    intro: ADVANCE_INTRO,
    schedule: formatScheduleBlock(saved.schedule),
    soundcheck_notes: formatCallout(saved.soundcheck_notes),
    // Editable, but defaults to the show's confirmed engineer.
    sound_engineer: saved.sound_engineer || (show.sound_engineer_name ?? ''),
    lineup: formatLineup(recipients.map((r) => r.name)),
    // The public page only once announced: before that /shows/BH-… 404s for
    // anyone but admins, so bands get the hub link alone (see advanceBody).
    show_url: show.announced ? showAdvanceUrl(show.catalogue_id) : '',
    hub_url: hubUrl,
    show_date: show.date ? formatAdvanceDate(show.date) : '',
  };
}

// Builds the band/crew hub URL for a show, generating the share token if needed
// (same token the Details-tab "Share" box and the /hub page use). Empty string if
// the show is gone — {{hub_url}} then substitutes to nothing rather than a broken
// link.
async function hubUrlFor(showId: number): Promise<string> {
  const token = await getOrCreateShareToken(showId);
  return token ? `${SITE_URL}/hub/${token}` : '';
}

// Matches the "tl;dr" marker through the bullet list that follows it — used to
// drop the hub callout in right below the asks. Lazy middle so it stops at the
// first bullet list; the greedy bullet run consumes consecutive "- "/"* " lines.
const TLDR_BLOCK = /\*\*tl;dr[\s\S]*?(?:\n[ \t]*[-*] .*)+/i;

// Ensures the hub link shows even in a saved template that predates the
// {{hub_url}} placeholder: if the body doesn't already reference it, insert a
// callout right below the tl;dr asks (or prepend at the top if there's no tl;dr
// block to anchor to). Once an author adds {{hub_url}} themselves (in Settings),
// their placement wins and nothing is inserted.
// The template body as it's rendered for this show: the hub callout ensured,
// and — while the show is unannounced — any line that uses {{show_url}}
// dropped, so a template that links the public page never sends an empty
// link (show_url is '' then; see buildTemplateVars).
function advanceBody(body: string, show: ShowForAdvanceRow): string {
  const withHub = ensureHubPlaceholder(body);
  if (show.announced) return withHub;
  return withHub
    .split('\n')
    .filter((line) => !/\{\{\s*show_url\s*\}\}/.test(line))
    .join('\n');
}

function ensureHubPlaceholder(body: string): string {
  if (/\{\{\s*hub_url\s*\}\}/.test(body)) return body;
  const callout =
    `> **[Open your advance portal →]({{hub_url}})** — upload your stage plot, build your ` +
    `input list, and message us back, all in one place (no login, no reply-all needed). ` +
    `Also has the schedule, gear/input needs, logistics, and RSVP count. (For the lineup + crew.)`;
  if (TLDR_BLOCK.test(body)) {
    return body.replace(TLDR_BLOCK, (m) => `${m}\n\n${callout}`);
  }
  return `${callout}\n\n${body}`;
}

interface ShowAdvanceRow {
  status: 'draft' | 'sent';
  sent_at: string | null;
  reply_token: string;
  vars: unknown;
  extra_emails: unknown;
}

// Full state for the Advance tab: show info, recipient list (with emails so the
// UI can flag missing ones), saved draft vars, status, a live preview rendered
// from the current default template, and the message thread.
export async function getShowAdvanceState(showId: number): Promise<ShowAdvanceState | null> {
  const show = await loadShowForAdvance(showId);
  if (!show) return null;

  const [recipients, soundEngineer, template, [advanceRow], messageRows, attachmentRows] = await Promise.all([
    loadRecipients(showId),
    getConfirmedSoundEngineer(showId),
    getDefaultAdvanceTemplate(),
    sql<ShowAdvanceRow[]>`
      select status, sent_at::text as sent_at, reply_token, vars, extra_emails
      from show_advances
      where show_id = ${showId}
    `,
    sql<Array<{
      id: number;
      band_id: number | null;
      direction: 'outbound' | 'inbound';
      from_email: string | null;
      to_emails: unknown;
      subject: string | null;
      body_html: string | null;
      body_text: string | null;
      created_at: string;
    }>>`
      select id, band_id, direction, from_email, to_emails, subject,
             body_html, body_text, created_at::text as created_at
      from advance_messages
      where show_id = ${showId}
      order by created_at asc
    `,
    sql<Array<{
      id: number;
      message_id: number;
      filename: string | null;
      content_type: string | null;
      size_bytes: number | null;
      url: string;
    }>>`
      select id, message_id, filename, content_type, size_bytes, url
      from advance_attachments
      where show_id = ${showId}
      order by created_at asc
    `,
  ]);

  // Group attachments under their message so each thread item carries its own.
  const attachmentsByMessage = new Map<number, AdvanceAttachment[]>();
  for (const a of attachmentRows) {
    const list = attachmentsByMessage.get(Number(a.message_id)) ?? [];
    list.push({
      id: Number(a.id),
      messageId: Number(a.message_id),
      filename: a.filename,
      contentType: a.content_type,
      sizeBytes: a.size_bytes === null ? null : Number(a.size_bytes),
      url: a.url,
    });
    attachmentsByMessage.set(Number(a.message_id), list);
  }

  const saved = advanceRow
    ? { ...EMPTY_VARS, ...normalizeAdvanceVars(advanceRow.vars) }
    : { ...EMPTY_VARS };
  const hubUrl = await hubUrlFor(showId);
  const templateVars = buildTemplateVars(show, recipients, saved, hubUrl);
  const preview = await renderAdvanceEmail(
    { subject: template.subject, body: advanceBody(template.body, show) },
    templateVars
  );

  return {
    showId,
    show: {
      title: show.title,
      date: show.date,
      slug: show.slug,
      soundEngineerName: show.sound_engineer_name ?? '',
    },
    recipients,
    soundEngineer,
    standardPay: DEFAULT_PAY_MARKDOWN,
    extraEmails: normalizeExtraEmails(advanceRow?.extra_emails),
    vars: saved,
    status: advanceRow ? advanceRow.status : 'none',
    sentAt: advanceRow?.sent_at ?? null,
    preview: { subject: preview.subject, html: preview.html },
    hubUrl,
    messages: messageRows.map((m) => ({
      id: Number(m.id),
      bandId: m.band_id === null ? null : Number(m.band_id),
      direction: m.direction,
      fromEmail: m.from_email,
      toEmails: Array.isArray(m.to_emails) ? (m.to_emails as string[]) : [],
      subject: m.subject,
      bodyHtml: m.body_html,
      bodyText: m.body_text,
      attachments: attachmentsByMessage.get(Number(m.id)) ?? [],
      createdAt: m.created_at,
    })),
  };
}

// Renders the current subject/body from template + vars for a show. Shared by
// the draft-save and send paths so both persist an identical rendering.
async function renderForShow(
  show: ShowForAdvanceRow,
  recipients: AdvanceRecipient[],
  saved: SavedAdvanceVars,
  hubUrl: string
): Promise<{ subject: string; html: string; markdown: string }> {
  const template = await getDefaultAdvanceTemplate();
  const templateVars = buildTemplateVars(show, recipients, saved, hubUrl);
  return renderAdvanceEmail(
    { subject: template.subject, body: advanceBody(template.body, show) },
    templateVars
  );
}

// Upserts the show_advances row with the rendered subject/body + saved vars,
// creating a reply token on first write. Never downgrades a 'sent' advance back
// to 'draft'. Returns the row's reply token.
async function upsertShowAdvance(
  showId: number,
  rendered: { subject: string; html: string },
  saved: SavedAdvanceVars,
  extraEmails: string[]
): Promise<string> {
  const token = generateReplyToken();
  const [row] = await sql<Array<{ reply_token: string }>>`
    insert into show_advances (show_id, subject, body, status, reply_token, vars, extra_emails)
    values (${showId}, ${rendered.subject}, ${rendered.html}, 'draft', ${token}, ${sql.json(saved as unknown as Record<string, string>)}, ${sql.json(extraEmails)})
    on conflict (show_id) do update
      set subject = excluded.subject,
          body = excluded.body,
          vars = excluded.vars,
          extra_emails = excluded.extra_emails,
          updated_at = now()
    returning reply_token
  `;
  // The schedule owns the show's doors / music times once it has them: copy
  // them onto the show now, so the public page, Square setup and the rest
  // don't wait for an Overview save (whose form may still hold the old times).
  const times = timesFromSchedule(saved.schedule);
  if (times.doorsTime) await sql`update shows set doors_time = ${times.doorsTime} where id = ${showId}`;
  if (times.showTime) await sql`update shows set show_time = ${times.showTime} where id = ${showId}`;
  return row.reply_token;
}

// The currently-saved per-show vars + extras, or null if no advance row yet.
// Backs the partial-update semantics below.
async function loadSavedAdvance(
  showId: number
): Promise<{ vars: SavedAdvanceVars; extraEmails: string[] } | null> {
  const [row] = await sql<Array<{ vars: unknown; extra_emails: unknown }>>`
    select vars, extra_emails from show_advances where show_id = ${showId}
  `;
  if (!row) return null;
  return {
    vars: { ...EMPTY_VARS, ...normalizeAdvanceVars(row.vars) },
    extraEmails: normalizeExtraEmails(row.extra_emails),
  };
}

// Saves the advance as a draft (no email sent). Returns the refreshed state.
// varsInput / extraEmailsInput are each OPTIONAL: undefined means "keep what's
// saved" — so the hub's inline editors can update just the schedule (or just
// the extras) without clobbering the other, and the invite button can send
// without re-submitting anything.
export async function saveShowAdvanceDraft(
  showId: number,
  varsInput: unknown,
  extraEmailsInput: unknown
): Promise<ShowAdvanceState | null> {
  const show = await loadShowForAdvance(showId);
  if (!show) return null;
  const recipients = await loadRecipients(showId);
  const existing = await loadSavedAdvance(showId);
  const saved =
    varsInput === undefined ? (existing?.vars ?? { ...EMPTY_VARS }) : normalizeAdvanceVars(varsInput);
  const extraEmails =
    extraEmailsInput === undefined ? (existing?.extraEmails ?? []) : normalizeExtraEmails(extraEmailsInput);
  const rendered = await renderForShow(show, recipients, saved, await hubUrlFor(showId));
  await upsertShowAdvance(showId, rendered, saved, extraEmails);
  return getShowAdvanceState(showId);
}

export interface SendAdvanceResult {
  sentCount: number;
  skipped: string[];
}

// Sends the group advance to the lineup, records the send, and marks the show
// advanced. Throws if the show is gone or no recipient has an email.
export async function sendShowAdvance(
  showId: number,
  varsInput: unknown,
  extraEmailsInput: unknown
): Promise<SendAdvanceResult> {
  const show = await loadShowForAdvance(showId);
  if (!show) throw new Error('Show not found');
  const recipients = await loadRecipients(showId);
  const existing = await loadSavedAdvance(showId);

  const withEmail = recipients.filter((r) => r.emails.length > 0);
  const skipped = recipients.filter((r) => r.emails.length === 0).map((r) => r.name);
  // undefined = keep what's saved (same partial-update semantics as the draft
  // save) — the hub's invite button sends with no body at all.
  const extraEmails =
    extraEmailsInput === undefined ? (existing?.extraEmails ?? []) : normalizeExtraEmails(extraEmailsInput);
  const engineer = await getConfirmedSoundEngineer(showId);

  // Full recipient set: band contacts + the confirmed engineer + any ad-hoc
  // extras, deduped case-insensitively (a band and an extra could overlap).
  const toEmails: string[] = [];
  const seen = new Set<string>();
  for (const email of [
    ...withEmail.flatMap((r) => r.emails),
    ...(engineer?.email ? [engineer.email] : []),
    ...extraEmails,
  ]) {
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    toEmails.push(email);
  }
  if (toEmails.length === 0) {
    throw new Error('No recipients have an email set — add a band contact or an additional email.');
  }

  const saved =
    varsInput === undefined ? (existing?.vars ?? { ...EMPTY_VARS }) : normalizeAdvanceVars(varsInput);
  const rendered = await renderForShow(show, recipients, saved, await hubUrlFor(showId));
  // Ensure the row (and its reply token) exists before sending, since the
  // Reply-To carries the token.
  const replyToken = await upsertShowAdvance(showId, rendered, saved, extraEmails);
  const { id: resendId } = await sendAdvanceEmail({
    toEmails,
    ccEmails: await getAdvanceWatchers(),
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.markdown,
    replyToken,
  });

  // Record the send. Not wrapped in a txn with the Resend call: the email has
  // already gone out by here, so we just persist what happened.
  await sql`
    update show_advances
    set status = 'sent', sent_at = now(), updated_at = now()
    where show_id = ${showId}
  `;

  for (const r of withEmail) {
    await sql`
      insert into advance_recipients (show_id, band_id, email)
      values (${showId}, ${r.bandId}, ${joinBandEmails(r.emails)})
      on conflict (show_id, band_id) do update set email = excluded.email
    `;
  }

  await sql`
    insert into advance_messages
      (show_id, direction, from_email, to_emails, subject, body_html, resend_id)
    values
      (${showId}, 'outbound', ${process.env.RESEND_ADVANCE_FROM_EMAIL ?? null},
       ${sql.json(toEmails)}, ${rendered.subject}, ${rendered.html}, ${resendId || null})
  `;

  // Keep the legacy boolean (migration 021) in sync so the shows list's
  // "advanced?" indicator reflects reality.
  await sql`update shows set advance_sent = true where id = ${showId}`;

  return { sentCount: toEmails.length, skipped };
}

// ---------------------------------------------------------------------------
// Inbound replies (Resend inbound webhook) + admin replies on the thread.
// ---------------------------------------------------------------------------

// One inbound attachment's bytes + metadata, already downloaded by the webhook
// (Resend's signed URL is short-lived). recordInboundReply re-hosts these in R2.
export interface InboundAttachmentInput {
  resendAttachmentId: string;
  filename: string | null;
  contentType: string;
  sizeBytes: number;
  buffer: Buffer;
}

// Re-hosts each attachment in R2 and records a row linked to the message. Skips
// any whose resend_attachment_id is already stored on this message so webhook
// retries / backfills don't duplicate. A single upload failure is logged and
// skipped rather than failing the whole reply.
async function storeInboundAttachments(
  showId: number,
  messageId: number,
  attachments: InboundAttachmentInput[]
): Promise<void> {
  if (attachments.length === 0) return;
  const existing = await sql<Array<{ resend_attachment_id: string | null }>>`
    select resend_attachment_id from advance_attachments where message_id = ${messageId}
  `;
  const seen = new Set(existing.map((r) => r.resend_attachment_id).filter(Boolean));

  for (const a of attachments) {
    if (seen.has(a.resendAttachmentId)) continue;
    try {
      const url = await uploadFileToR2(
        ADVANCE_ATTACHMENTS_FOLDER,
        a.buffer,
        a.contentType,
        a.filename
      );
      await sql`
        insert into advance_attachments
          (message_id, show_id, filename, content_type, size_bytes, url, resend_attachment_id)
        values
          (${messageId}, ${showId}, ${a.filename}, ${a.contentType}, ${a.sizeBytes}, ${url}, ${a.resendAttachmentId})
      `;
    } catch (e) {
      console.error('[advance] failed to store inbound attachment', a.filename, e);
    }
  }
}

// Records a band's reply, delivered by the Resend inbound webhook. The show is
// found by the reply token (from the advance-{token}@... address); the band is
// attributed by matching the sender against the recipients we sent to. Idempotent
// on resendId so webhook retries don't double-insert.
export async function recordInboundReply(input: {
  token: string;
  fromEmail: string;
  toEmails: string[];
  subject: string | null;
  html: string | null;
  text: string | null;
  resendId: string;
  attachments?: InboundAttachmentInput[];
}): Promise<{ matched: boolean; deduped: boolean }> {
  const [advance] = await sql<Array<{ show_id: number }>>`
    select show_id from show_advances where reply_token = ${input.token}
  `;
  if (!advance) return { matched: false, deduped: false };
  const showId = Number(advance.show_id);

  // Dedupe webhook retries — but if we already stored this reply WITHOUT a body
  // (e.g. the body wasn't retrievable on the first delivery) and this delivery
  // carries one, backfill it rather than skipping. Resend retries the same event
  // on non-2xx, so this lets a later attempt (or a manual replay) fill the gap.
  const [existing] = await sql<
    Array<{ id: number; body_html: string | null; body_text: string | null }>
  >`
    select id, body_html, body_text from advance_messages
    where resend_id = ${input.resendId} limit 1
  `;
  if (existing) {
    const hadBody = existing.body_html || existing.body_text;
    const haveBody = input.html || input.text;
    if (!hadBody && haveBody) {
      await sql`
        update advance_messages
        set body_html = ${input.html}, body_text = ${input.text}
        where id = ${existing.id}
      `;
    }
    // Backfill attachments a first delivery may have missed (storeInboundAttachments
    // dedupes on resend_attachment_id, so re-runs are safe).
    if (input.attachments?.length) {
      await storeInboundAttachments(showId, existing.id, input.attachments);
    }
    return { matched: true, deduped: true };
  }

  const sender = extractEmailAddress(input.fromEmail);
  // email holds every address the band had when the advance went out.
  const [recip] = await sql<Array<{ band_id: number }>>`
    select band_id from advance_recipients
    where show_id = ${showId} and ${sender} = any(regexp_split_to_array(lower(email), '\\s*,\\s*'))
    limit 1
  `;
  const bandId = recip ? Number(recip.band_id) : null;

  const [inserted] = await sql<Array<{ id: number }>>`
    insert into advance_messages
      (show_id, band_id, direction, from_email, to_emails, subject, body_html, body_text, resend_id)
    values
      (${showId}, ${bandId}, 'inbound', ${input.fromEmail}, ${sql.json(input.toEmails)},
       ${input.subject}, ${input.html}, ${input.text}, ${input.resendId})
    returning id
  `;

  if (input.attachments?.length) {
    await storeInboundAttachments(showId, Number(inserted.id), input.attachments);
  }

  if (bandId !== null) {
    await sql`
      update advance_recipients
      set responded_at = now()
      where show_id = ${showId} and band_id = ${bandId} and responded_at is null
    `;
  }

  return { matched: true, deduped: false };
}

// Sends an admin message on the show's channel: it lands on the thread (admin
// tab + portal message board), and — when viaEmail — also goes out to the whole
// lineup + engineer + extras, CC'ing the watchers, with the show's Reply-To
// token so replies keep threading back. Unlike the old "reply" this doesn't
// require the advance to have been sent: messaging the bands works at any point
// (the show_advances row + reply token are created on first use).
export async function sendShowMessage(
  showId: number,
  bodyMarkdown: string,
  { viaEmail }: { viaEmail: boolean }
): Promise<{ sentCount: number; emailed: boolean }> {
  const text = bodyMarkdown.trim();
  if (!text) throw new Error('Message is empty.');

  if (!viaEmail) {
    // Board-only note: on the thread and the portal, but nobody is emailed.
    await sql`
      insert into advance_messages
        (show_id, direction, from_email, to_emails, subject, body_text)
      values
        (${showId}, 'outbound', null, '[]'::jsonb, null, ${text.slice(0, 5000)})
    `;
    return { sentCount: 0, emailed: false };
  }

  let [advance] = await sql<
    Array<{ reply_token: string; subject: string; status: string; extra_emails: unknown }>
  >`
    select reply_token, subject, status, extra_emails from show_advances where show_id = ${showId}
  `;
  if (!advance) {
    // First contact before any draft exists — create the row (and its reply
    // token) from the current template + empty vars so the thread can start.
    const show = await loadShowForAdvance(showId);
    if (!show) throw new Error('Show not found');
    const recipients = await loadRecipients(showId);
    const rendered = await renderForShow(show, recipients, { ...EMPTY_VARS }, await hubUrlFor(showId));
    await upsertShowAdvance(showId, rendered, { ...EMPTY_VARS }, []);
    [advance] = await sql<
      Array<{ reply_token: string; subject: string; status: string; extra_emails: unknown }>
    >`
      select reply_token, subject, status, extra_emails from show_advances where show_id = ${showId}
    `;
  }

  const recipients = await loadRecipients(showId);
  const engineer = await getConfirmedSoundEngineer(showId);
  const toEmails = Array.from(
    new Set([
      ...recipients.flatMap((r) => r.emails),
      ...(engineer?.email ? [engineer.email] : []),
      ...normalizeExtraEmails(advance.extra_emails),
    ])
  );
  if (toEmails.length === 0) throw new Error('No recipients have an email set.');

  const html = await renderReplyHtml(text);
  // "Re:" only once the thread already has an emailed message (the advance send
  // or a prior message) — a first message shouldn't pretend to be a reply.
  const [priorEmail] = await sql<Array<{ id: number }>>`
    select id from advance_messages
    where show_id = ${showId} and resend_id is not null
    limit 1
  `;
  const subject =
    priorEmail && !advance.subject.startsWith('Re:') ? `Re: ${advance.subject}` : advance.subject;

  const { id: resendId } = await sendAdvanceEmail({
    toEmails,
    ccEmails: await getAdvanceWatchers(),
    subject,
    html,
    text,
    replyToken: advance.reply_token,
  });

  await sql`
    insert into advance_messages
      (show_id, direction, from_email, to_emails, subject, body_html, body_text, resend_id)
    values
      (${showId}, 'outbound', ${process.env.RESEND_ADVANCE_FROM_EMAIL ?? null},
       ${sql.json(toEmails)}, ${subject}, ${html}, ${text}, ${resendId || null})
  `;

  return { sentCount: toEmails.length, emailed: true };
}
