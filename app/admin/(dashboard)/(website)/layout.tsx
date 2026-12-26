import SectionTabs from '@/components/admin/SectionTabs';
import { WEBSITE_TABS } from '@/components/admin/nav';

// Website: what the public site leads with, and who's visiting it. A route
// group, so the URLs don't change.
export default function WebsiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-8">
        <SectionTabs label="Website" tabs={WEBSITE_TABS} />
      </div>
      {children}
    </>
  );
}
