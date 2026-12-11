import SectionTabs from '@/components/admin/SectionTabs';
import { BOOKING_TABS } from '@/components/admin/nav';

// Booking: the planning board and the band submissions that feed it. A route
// group, so the URLs don't change.
export default function BookingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-8">
        <SectionTabs label="Booking" tabs={BOOKING_TABS} />
      </div>
      {children}
    </>
  );
}
