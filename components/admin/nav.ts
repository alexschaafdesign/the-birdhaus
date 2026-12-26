// The admin's sections, for the 2027 sidebar (AdminSidebar).

export interface AdminNavLink {
  href: string;
  label: string;
  // Other paths that count as this link (a section with its own tabs).
  match?: string[];
}

// A busy section is one sidebar link; its pages share a tab bar (SectionTabs,
// from that section's layout). The first tab is where the sidebar link goes.
// Every page must be reachable from the sidebar or from one of these lists.
export const BOOKING_TABS: AdminNavLink[] = [
  { href: '/admin/booking', label: 'Booking' },
  { href: '/admin/submissions', label: 'Submissions' },
];

export const REHEARSAL_TABS: AdminNavLink[] = [
  { href: '/admin/rehearsal/requests', label: 'Requests' },
  { href: '/admin/rehearsal/calendar', label: 'Calendar' },
  { href: '/admin/rehearsal/bands', label: 'Bands' },
  { href: '/admin/rehearsal/leads', label: 'Leads' },
  // Same view as Money → Rehearsals (IncomeView).
  { href: '/admin/rehearsal/money', label: 'Money' },
  { href: '/admin/rehearsal/settings', label: 'Settings' },
];

export const BANDS_TABS: AdminNavLink[] = [
  { href: '/admin/bands', label: 'Bands' },
  { href: '/admin/alumni', label: 'Alumni' },
];

export const CREW_TABS: AdminNavLink[] = [
  { href: '/admin/crew', label: 'Logins' },
  { href: '/admin/sound-engineers', label: 'Sound' },
  { href: '/admin/photographers', label: 'Photo' },
  { href: '/admin/door-persons', label: 'Door' },
];

// Overview first, Expenses last (parked).
export const MONEY_TABS: AdminNavLink[] = [
  { href: '/admin/budget', label: 'Overview' },
  { href: '/admin/settlements', label: 'Shows' },
  { href: '/admin/income', label: 'Rehearsals' },
  { href: '/admin/songhaus', label: 'Songhaus' },
  { href: '/admin/private-events', label: 'Private events' },
  { href: '/admin/timesheet', label: 'Timesheet' },
  { href: '/admin/year', label: 'Year in Review' },
  { href: '/admin/expenses', label: 'Expenses' },
];

export const WEBSITE_TABS: AdminNavLink[] = [
  { href: '/admin/home', label: 'Home page' },
  { href: '/admin/visitors', label: 'Analytics' },
];

// One sidebar link standing for a whole tabbed section.
function section(label: string, tabs: AdminNavLink[]): AdminNavLink {
  return { href: tabs[0].href, label, match: tabs.map((t) => t.href) };
}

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
      section('Booking', BOOKING_TABS),
      { href: '/admin/series', label: 'Series' },
    ],
  },
  {
    label: 'Studio',
    links: [
      section('Rehearsals', REHEARSAL_TABS),
      { href: '/admin/producing', label: 'Producing' },
      { href: '/admin/design', label: 'Design' },
    ],
  },
  {
    label: 'People',
    links: [section('Bands', BANDS_TABS), section('Crew', CREW_TABS)],
  },
  {
    label: 'Public',
    links: [
      section('Website', WEBSITE_TABS),
      { href: '/admin/tv', label: 'TV Screen' },
    ],
  },
  {
    label: 'Money',
    links: [section('Money', MONEY_TABS)],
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
