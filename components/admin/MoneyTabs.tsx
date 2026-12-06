'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MONEY_TABS, adminLinkActive } from './nav';

// The Money section's tab bar, above every Money page (the (money) route
// group's layout). Same rail as ShowTabs: accent-red on the active tab.
const CLS = {
  nav: 'flex gap-5 overflow-x-auto text-body-3 border-b-2 border-surface-ink',
  active: 'pb-2 -mb-0.5 border-b-4 border-accent-red text-accent-red font-bold shrink-0',
  idle: 'pb-2 -mb-0.5 border-b-4 border-transparent hover:text-accent-red shrink-0',
};

export default function MoneyTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Money sections" className={CLS.nav}>
      {MONEY_TABS.map((tab) => {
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
