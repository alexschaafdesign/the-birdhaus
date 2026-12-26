import { cookies } from 'next/headers';
import { SESSION_COOKIE, verifyAdminToken } from '@/lib/auth';
import { getClientIp } from '@/lib/rate-limit';
import { deviceOf, isBot, publicPath, sourceOf } from '@/lib/visits/classify';
import { recordView } from '@/lib/visits/record';

export const dynamic = 'force-dynamic';

const done = () => new Response(null, { status: 204 });

// One page view from the browser (components/analytics/VisitTracker). Always
// answers 204: a visitor's page never depends on it, and a view that isn't
// counted (staff, bots, private pages) isn't an error.
export async function POST(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return done();
  const userAgent = request.headers.get('user-agent');
  if (!userAgent || isBot(userAgent)) return done();

  const body = await request.json().catch(() => null);
  const path = publicPath(body?.path);
  if (!path) return done();

  // Our own clicking around isn't traffic.
  if (await verifyAdminToken((await cookies()).get(SESSION_COOKIE)?.value)) return done();

  try {
    await recordView({
      path,
      source: sourceOf({ utm: body.utm, referrer: body.referrer, userAgent, host: request.headers.get('host') }),
      device: deviceOf(userAgent),
      ip: getClientIp(request),
      userAgent,
    });
  } catch (err) {
    console.error('[visit] not recorded:', err);
  }
  return done();
}
