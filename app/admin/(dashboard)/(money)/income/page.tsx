import IncomeView, { type IncomeSearchParams } from '@/components/admin/rehearsal/IncomeView';

export const dynamic = 'force-dynamic';

// Money → Rehearsals. The same view as Rehearsals → Money.
export default function IncomePage({ searchParams }: { searchParams: IncomeSearchParams }) {
  return <IncomeView overline="Money" title="Rehearsal Income" searchParams={searchParams} />;
}
