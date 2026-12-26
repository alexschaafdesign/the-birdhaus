import { getTodayCentral } from '@/lib/shows';
import { buildPublicShowsFeed, isLivePublicShowsFeedToken } from '@/lib/public-shows-feed';

export const dynamic = 'force-dynamic';

// Subscribed feed of confirmed public shows. No session (calendar apps can't
// log in): the secret token in the path is the credential. Unknown or revoked
// tokens, including the master calendar's, get a bare 404.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!(await isLivePublicShowsFeedToken(token.replace(/\.ics$/, '')))) {
    return new Response('Not found', { status: 404 });
  }
  return new Response(await buildPublicShowsFeed(getTodayCentral()), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="birdhaus-shows.ics"',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}
