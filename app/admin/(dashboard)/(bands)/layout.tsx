import SectionTabs from '@/components/admin/SectionTabs';
import { BANDS_TABS } from '@/components/admin/nav';

// Bands: the directory and the alumni tally. A route group, so the URLs don't
// change.
export default function BandsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-8">
        <SectionTabs label="Bands" tabs={BANDS_TABS} />
      </div>
      {children}
    </>
  );
}
