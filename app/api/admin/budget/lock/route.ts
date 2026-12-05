import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { lockPlan, unlockPlan } from '@/lib/budget/plan-data';

// Money → Budget: lock a year's plan as its budget ({ year, lock: true }), or
// unlock it ({ year, lock: false }). Locking again replaces the frozen copy.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { year?: unknown; lock?: unknown } | null;
  const year = body?.year;
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 2020 || year > 2100)
    return NextResponse.json({ error: 'Bad year.' }, { status: 400 });
  if (body?.lock === false) {
    await unlockPlan(year);
    return NextResponse.json({ ok: true });
  }
  if (!(await lockPlan(year))) return NextResponse.json({ error: 'Save a plan for that year first.' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
