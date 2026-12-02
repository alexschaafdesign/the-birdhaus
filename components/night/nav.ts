import type { RailNavEntry } from '@/components/ui/RailNav';

export const TAGLINE = 'A HUMBLE DIY MUSIC EMPIRE IN SOUTH MINNEAPOLIS';

// The path the nav treats as current on the Fresh Cuts view of the archive
// (/archive?series=fc). activeRailItem matches paths only, so the archive
// passes this as SiteFrame's navPath when series=fc.
export const FRESH_CUTS_NAV_PATH = '/fresh-cuts';

// Header nav. `match` = the route prefixes that make an item active (see
// activeRailItem); any other route gets no active item. '/' only matches
// exactly, so it never claims the whole site.
export const NAV: RailNavEntry[] = [
  // /shows/[id] is one URL per night: VENUE while it's ahead; an archived
  // night lights ARCHIVE instead (SiteFrame's navPath override).
  { label: 'VENUE', href: '/', match: ['/', '/shows'] },
  { label: 'ARCHIVE', href: '/archive', match: ['/archive', '/videos', '/photos', '/bands'] },
  // LABEL stays out until /label exists (after launch):
  // { label: 'LABEL', href: '/label', match: ['/label'] },
  // FRESH CUTS is hidden for now; /archive?series=fc still works (it lights
  // nothing). Put it back with:
  // { label: 'FRESH CUTS', href: '/archive?series=fc', match: [FRESH_CUTS_NAV_PATH] },
  // The rehearsal room pitch. Hidden-page safe: /rehearsal 404s for the
  // public while its Settings switch is off, so flip that before relying on it.
  { label: 'REHEARSAL', href: '/rehearsal', match: ['/rehearsal'] },
  { label: 'ABOUT/CONTACT', href: '/contact', match: ['/contact'] },
  // SONGHAUS (what Song Club became) moved out of the nav to a paragraph on
  // /contact; the archive links it too.
];
