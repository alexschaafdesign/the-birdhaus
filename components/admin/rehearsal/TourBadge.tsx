import { ADMIN_TYPE } from '@/components/admin/ui';

// Marks a tour wherever rehearsal bookings are listed. A category, not a
// status, so plain ink.
export default function TourBadge() {
  return <span className={`${ADMIN_TYPE.overline} border-surface-ink border px-1 whitespace-nowrap`}>Tour</span>;
}
