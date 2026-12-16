import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { inviteLead, setLeadStatus } from '@/lib/rehearsal/leads';
import { sendInviteEmail } from '@/lib/rehearsal/emails';
import { INVITE_MESSAGE_MAX } from '@/lib/rehearsal/lead-rules';

// Lead actions: invite (creates the band + link and emails it, with an optional
// message), archive, restore. Inviting again just re-sends the email.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const id = Number((await params).id);
  const body = await request.json().catch(() => null);
  const action = body?.action;
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'Bad id' }, { status: 400 });
  if (action === 'invite') {
    // Checked before the band is made, so a bad message leaves the lead as it was.
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (message.length > INVITE_MESSAGE_MAX) {
      return NextResponse.json({ error: `Keep the message under ${INVITE_MESSAGE_MAX} characters.` }, { status: 400 });
    }
    const r = await inviteLead(id);
    if (!r) return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
    const emailed = await sendInviteEmail(r.bandId, message);
    return NextResponse.json({ ok: true, bandId: r.bandId, emailed });
  }
  if (action === 'archive' || action === 'restore') {
    const ok = await setLeadStatus(id, action === 'archive' ? 'archived' : 'new');
    if (!ok) return NextResponse.json({ error: 'Invited leads stay as they are.' }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
