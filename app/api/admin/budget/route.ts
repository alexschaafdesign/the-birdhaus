import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { validatePlan } from '@/lib/budget/plan';
import { savePlan } from '@/lib/budget/plan-data';

// Money → Budget: save a year's operating plan (creates it if new).
export async function PUT(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const result = validatePlan(await request.json().catch(() => null));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(await savePlan(result.value));
}
