import SectionTabs from '@/components/admin/SectionTabs';
import { MONEY_TABS } from '@/components/admin/nav';

// Money: one sidebar link, with a tab bar over its pages. A route group, so the
// URLs don't change.
export default function MoneyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-8">
        <SectionTabs label="Money" tabs={MONEY_TABS} />
      </div>
      {children}
    </>
  );
}
