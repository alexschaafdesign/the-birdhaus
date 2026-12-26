'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { adminLinkActive, type AdminNavLink } from './nav';

// A section's tab bar (Money, Booking, Rehearsals, Bands, Crew, Website), above every page in
// it. Rendered by that section's layout; the lists are in ./nav. Same rail as
// ShowTabs: accent-red on the active tab.
const CLS = {
  nav: 'flex gap-5 overflow-x-auto overflow-y-hidden text-body-3 border-b-2 border-surface-ink',
  active: 'pb-2 -mb-0.5 border-b-4 border-accent-red text-accent-red font-bold shrink-0',
  idle: 'pb-2 -mb-0.5 border-b-4 border-transparent hover:text-accent-red shrink-0',
};

export default function SectionTabs({ label, tabs }: { label: string; tabs: AdminNavLink[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={`${label} sections`} className={CLS.nav}>
      {tabs.map((tab) => {
        const active = adminLinkActive(pathname, tab.href);
        return (
          <Link key={tab.href} href={tab.href} aria-current={active ? 'page' : undefined} className={active ? CLS.active : CLS.idle}>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
