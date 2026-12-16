import SectionTabs from '@/components/admin/SectionTabs';
import { REHEARSAL_TABS } from '@/components/admin/nav';

// Rehearsals: one sidebar link, with a tab bar over its pages.
export default function RehearsalLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-8">
        <SectionTabs label="Rehearsals" tabs={REHEARSAL_TABS} />
      </div>
      {children}
    </>
  );
}
