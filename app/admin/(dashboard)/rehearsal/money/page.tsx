import IncomeView, { type IncomeSearchParams } from '@/components/admin/rehearsal/IncomeView';

export const dynamic = 'force-dynamic';

// Rehearsals → Money. The same view as Money → Rehearsals.
export default function RehearsalMoneyPage({ searchParams }: { searchParams: IncomeSearchParams }) {
  return <IncomeView overline="Rehearsal" title="Money" searchParams={searchParams} />;
}
