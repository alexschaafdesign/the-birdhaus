import Link from 'next/link';
import { chicagoDate } from '@/lib/rehearsal/availability';
import { bookedByMonth, getBudget, planTemplate } from '@/lib/budget/plan-data';
import PlanForm from '@/components/admin/budget/PlanForm';
import { ADMIN_TYPE, PageHeader } from '@/components/admin/ui';

export const dynamic = 'force-dynamic';

// Money → Budget → Edit plan: a year's averages and monthly counts
// (lib/budget/plan.ts). A year with no plan starts from the last one.

export default async function BudgetPlanPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const sp = await searchParams;
  const year = sp.year && /^\d{4}$/.test(sp.year) ? Number(sp.year) : Number(chicagoDate(new Date()).slice(0, 4));
  const [{ plan: saved, lockedAt }, booked] = await Promise.all([getBudget(year), bookedByMonth(year)]);
  const initial = saved ?? (await planTemplate(year));
  const lockedLabel = lockedAt ? lockedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' }) : null;

  return (
    <main className="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-8">
      <PageHeader
        overline={
          <Link href={`/admin/budget?year=${year}`} className={ADMIN_TYPE.link}>
            Money · Budget {year}
          </Link>
        }
        title={lockedAt ? `${year} forecast` : `${year} plan`}
        description={
          lockedAt
            ? 'Your current best guess for the year. The locked budget stays as it was; the Budget page uses this for the forecast.'
            : 'What an average show and rehearsal brings in and costs, and how many of each you expect per month. The budget is these multiplied out. Lock it when the year starts.'
        }
      />
      <PlanForm key={year} initial={initial} saved={saved !== null} booked={booked} lockedAt={lockedLabel} />
    </main>
  );
}
