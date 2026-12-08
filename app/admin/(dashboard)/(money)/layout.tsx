import MoneyTabs from '@/components/admin/MoneyTabs';

// Money: one sidebar link, with a tab bar over its pages (Overview = Budget,
// Shows = Settlements, Rehearsals = Rehearsal Income, Producing, Design, Songhaus,
// Year in Review, Expenses). A route group, so the URLs don't change.
export default function MoneyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-8">
        <MoneyTabs />
      </div>
      {children}
    </>
  );
}
