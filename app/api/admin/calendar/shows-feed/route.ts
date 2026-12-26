import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { publicShowsFeedUrl, resetPublicShowsFeedToken } from '@/lib/public-shows-feed';

// Revokes the public shows feed's URL and issues a new one. The master
// calendar's link is untouched.
export async function POST() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json({ url: publicShowsFeedUrl(await resetPublicShowsFeedToken()) });
}
