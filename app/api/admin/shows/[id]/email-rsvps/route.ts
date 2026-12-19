import { NextResponse } from 'next/server';
import { getRsvpsForShow } from '@/lib/rsvps';
import { getShowPurchaseMatches } from '@/lib/square';
import { sendRsvpBlast } from '@/lib/rsvp-email';
import { blastTicketLink, hasLinkToken } from '@/lib/rsvp-blast';
import { getShowById } from '@/lib/shows';
import { rsvpRefSecret, signRsvpRef } from '@/lib/rsvp-ref';
import { requireAdmin } from '@/lib/admin-session';
import { sql } from '@/lib/db';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseId(id: string): number | null {
  const parsed = Number(id);
  return Number.isInteger(parsed) ? parsed : null;
}

// One-off blast to everyone who RSVPed for a show, or only those who haven't
// bought ({link} and the non-buyers' donate button: lib/rsvp-blast). Guarded by
// proxy.ts admin middleware (matches /api/admin/:path*) and requireAdmin.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  const showId = parseId(id);
  if (showId === null) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const subject = typeof body?.subject === 'string' ? body.subject.trim() : '';
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  const audience = body?.audience === 'not-bought' ? 'not-bought' : 'all';
  if (!subject || !message) {
    return NextResponse.json({ error: 'Subject and message are required' }, { status: 400 });
  }

  const show = await getShowById(showId);
  if (!show) {
    return NextResponse.json({ error: 'Show not found' }, { status: 404 });
  }
  // The donate link for {link} and the non-buyers' button: the show's own
  // ticket link (guarded off production by lib/staging), or none.
  const ticketUrl = show.ticketUrl ?? null;
  if (hasLinkToken(message) && !ticketUrl) {
    return NextResponse.json(
      { error: 'This show has no ticket link, so {link} has nothing to point to. Remove it or set up tickets first.' },
      { status: 400 },
    );
  }

  const { rsvps } = await getRsvpsForShow(showId);

  // For the "haven't bought" audience, find which RSVP emails have a matching
  // Square purchase and exclude them.
  const paidEmails =
    audience === 'not-bought'
      ? (await getShowPurchaseMatches(showId, rsvps.map((r) => ({ email: r.email, buyerEmail: r.buyer_email })))).paidEmails
      : new Set<string>();

  // Dedupe by lowercased email so someone who RSVPed twice only gets one copy,
  // drop anything that isn't a valid address, and (for not-bought) skip buyers.
  // Party size for the link: the largest RSVP under that email.
  const partySize = new Map<string, number>();
  for (const r of rsvps) {
    const key = r.email.trim().toLowerCase();
    partySize.set(key, Math.max(partySize.get(key) ?? 1, r.guests || 1));
  }
  const secret = rsvpRefSecret();
  const seen = new Set<string>();
  const recipients: { name: string; email: string; link: string | null }[] = [];
  const invalid: string[] = [];
  for (const r of rsvps) {
    const email = r.email.trim();
    const key = email.toLowerCase();
    if (!email || seen.has(key)) continue;
    seen.add(key);
    if (paidEmails.has(key)) continue;
    if (!EMAIL_REGEX.test(email)) {
      invalid.push(email);
      continue;
    }
    // Each link carries that RSVP's signed reference (lib/rsvp-ref), so a
    // purchase from it matches this RSVP whatever email Square ends up with.
    const ref = secret ? signRsvpRef({ rsvpId: Number(r.id), showId }, secret) : null;
    recipients.push({ name: r.name, email, link: blastTicketLink(ticketUrl, partySize.get(key) ?? 1, ref) });
  }

  if (recipients.length === 0) {
    return NextResponse.json({ sent: 0, failed: [], recipientCount: 0, invalid, audience });
  }

  const { sent, failed } = await sendRsvpBlast({
    recipients,
    subject,
    bodyText: message,
    button: audience === 'not-bought',
  });

  // Logged for the composer's "last sent" line. Never fails the response: the
  // emails are already out.
  let sentAt: string | null = null;
  if (sent > 0) {
    try {
      const [row] = await sql<{ sentAt: string }[]>`
        insert into rsvp_blasts (show_id, audience, subject, sent_count)
        values (${showId}, ${audience}, ${subject}, ${sent})
        returning to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "sentAt"
      `;
      sentAt = row?.sentAt ?? null;
    } catch (err) {
      console.error(`[email-rsvps] logging blast for show ${showId} failed`, err);
    }
  }

  return NextResponse.json({
    sent,
    failed,
    recipientCount: recipients.length,
    invalid,
    audience,
    sentAt,
  });
}
