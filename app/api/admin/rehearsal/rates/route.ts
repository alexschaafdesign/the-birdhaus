import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-session';
import { getRehearsalSettings, updateRateCard, validateRateCard } from '@/lib/rehearsal/settings';

// The rate card: shown on /rehearsal, in the invite and as soft estimates, and
// the price of each session for bands that pay through Square first.

export async function PUT(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const result = validateRateCard(await request.json().catch(() => null));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  await updateRateCard(result.value);
  const s = await getRehearsalSettings();
  return NextResponse.json({
    rateHourlyCents: s.rateHourlyCents,
    ratePackages: s.ratePackages,
    rateRegularText: s.rateRegularText,
    rateFlexibleText: s.rateFlexibleText,
    estimatesEnabled: s.estimatesEnabled,
    prepayNewBands: s.prepayNewBands,
  });
}
