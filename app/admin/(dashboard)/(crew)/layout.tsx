import SectionTabs from '@/components/admin/SectionTabs';
import { CREW_TABS } from '@/components/admin/nav';

// Crew: logins plus the sound, photo and door directories. A route group, so
// the URLs don't change.
export default function CrewLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-8">
        <SectionTabs label="Crew" tabs={CREW_TABS} />
      </div>
      {children}
    </>
  );
}
