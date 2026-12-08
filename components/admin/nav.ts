// The admin's sections, for the 2027 sidebar (AdminSidebar).

export interface AdminNavLink {
  href: string;
  label: string;
  // Other paths that count as this link (a section with its own tabs).
  match?: string[];
}

// Money is one sidebar link; its pages share a tab bar (MoneyTabs, from the
// (money) route group's layout). Overview first, Expenses last (parked).
export const MONEY_TABS: AdminNavLink[] = [
  { href: '/admin/budget', label: 'Overview' },
  { href: '/admin/settlements', label: 'Shows' },
  { href: '/admin/income', label: 'Rehearsals' },
  { href: '/admin/producing', label: 'Producing' },
  { href: '/admin/design', label: 'Design' },
  { href: '/admin/songhaus', label: 'Songhaus' },
  { href: '/admin/year', label: 'Year in Review' },
  { href: '/admin/expenses', label: 'Expenses' },
];

export interface AdminNavGroup {
  label: string;
  links: AdminNavLink[];
}

export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: 'Calendar',
    links: [{ href: '/admin/calendar', label: 'Calendar' }],
  },
  {
    label: 'Shows',
    links: [
      { href: '/admin/shows', label: 'Shows' },
      { href: '/admin/series', label: 'Series' },
      { href: '/admin/home', label: 'Home Page' },
      { href: '/admin/booking', label: 'Booking' },
      { href: '/admin/submissions', label: 'Submissions' },
      { href: '/admin/tv', label: 'TV Screen' },
    ],
  },
  {
    label: 'Bands',
    links: [{ href: '/admin/bands', label: 'Bands' }],
  },
  {
    label: 'Rehearsal',
    links: [
      { href: '/admin/rehearsal/requests', label: 'Requests' },
      { href: '/admin/rehearsal/calendar', label: 'Calendar' },
      { href: '/admin/rehearsal/bands', label: 'Bands' },
      { href: '/admin/rehearsal/leads', label: 'Leads' },
      { href: '/admin/rehearsal/settings', label: 'Settings' },
    ],
  },
  {
    label: 'Money',
    links: [{ href: '/admin/budget', label: 'Money', match: MONEY_TABS.map((t) => t.href) }],
  },
  {
    label: 'Crew',
    links: [
      { href: '/admin/crew', label: 'Crew' },
      { href: '/admin/sound-engineers', label: 'Sound Engineers' },
      { href: '/admin/photographers', label: 'Photographers' },
      { href: '/admin/door-persons', label: 'Door People' },
      { href: '/admin/timesheet', label: 'Timesheet' },
    ],
  },
  {
    label: 'Settings',
    links: [{ href: '/admin/settings', label: 'Settings' }],
  },
];

export function adminLinkActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function navLinkActive(pathname: string, link: AdminNavLink) {
  return [link.href, ...(link.match ?? [])].some((href) => adminLinkActive(pathname, href));
}

export function activeAdminGroup(pathname: string) {
  return ADMIN_NAV.find((group) => group.links.some((link) => navLinkActive(pathname, link)));
}
