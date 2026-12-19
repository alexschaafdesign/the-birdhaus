// The standard RSVP and donation confirmation emails, as templates. Both what
// is sent when a show has no text of its own, and the starting point when you
// write one in the show form. Rendered by lib/confirmation-render.
//
// Pure and import-free: the show form (client) uses it too.

/** A show's own copy for one confirmation email. */
export type ConfirmationCopy = {
  /** Added after the thanks line of the standard email; unused with a `body`. */
  note?: string | null;
  subject?: string | null;
  /** The whole email. Null = the standard one. */
  body?: string | null;
};

export type ConfirmationKind = 'rsvp' | 'donation';

export const BIRDHAUS_ADDRESS = '3721 17th Ave S';

export const STANDARD_SUBJECT: Record<ConfirmationKind, string> = {
  rsvp: 'Your entry info for {show}!',
  donation: "You're locked in for {show}!",
};

const LOCATION =
  `the BIRDHAUS is located at **${BIRDHAUS_ADDRESS}, Minneapolis MN 55407**, near Powderhorn Park. The house has a red roof, a little free library in front, and a pride flag in the porch window.`;
const TIMES = 'Doors open at **{doors}** and music starts at **{music}**.';
const CLOSING = 'Let me know if you have any questions or concerns, otherwise see you soon!';
const SIGNOFF = 'alex / the BIRDHAUS';

type StarterInput = {
  note?: string | null;
  /** Doors and music times are both set. */
  hasTimes: boolean;
  /** The show has a donate link. */
  hasTickets: boolean;
  /**
   * More RSVPs than room (lib/high-demand): the spots still open online. The
   * RSVP email's donate paragraph then says a free RSVP won't hold a spot.
   */
  spotsLeft?: number | null;
};

export function standardBody(
  kind: ConfirmationKind,
  { note, hasTimes, hasTickets, spotsLeft = null }: StarterInput,
): string {
  const shared = [...(note?.trim() ? [note.trim()] : []), LOCATION, ...(hasTimes ? [TIMES] : [])];
  if (kind === 'donation') {
    return [
      'hi!',
      'Thanks for your {amount} donation for **{show}** on {date}. {your spot is} locked in!',
      ...shared,
      "No need to print anything — just give your name or email at the door and you're in.",
      '{show button}',
      CLOSING,
      SIGNOFF,
    ].join('\n\n');
  }
  const rsvpNote =
    "Important -- your RSVP is mostly a way to get the address and help us predict turnout — it doesn't guarantee a spot.";
  return [
    '{flyer}',
    'hi {name}!',
    'Thanks for RSVPing for **{show}** on {date}!',
    ...shared,
    ...(hasTickets && spotsLeft !== null && spotsLeft > 0
      ? [
          `Heads up: more people have RSVP'd for this show than we have room for, so your RSVP gets you the address but doesn't hold a spot. An advance donation does, and **${spotsLeft} spot${spotsLeft === 1 ? ' is' : 's are'} still open online**:\n{donate button}`,
        ]
      : hasTickets
      ? [
          `${rsvpNote} If you want to guarantee your spot, you can donate online:\n{donate button}`,
          "(It's rare that we actually sell out, but you never know geez)",
        ]
      : [rsvpNote]),
    "There's technically no required entry fee — we take donations via Venmo, cash, or credit card/Apple Pay. Suggested donation is **$20**, but pay what you can. No one will be turned away for lack of funds. It's very important to us to try and pay performers well!! every show, 75% of the door money goes directly to the bands, and 25% to the venue to help cover costs (sound engineer, photographer, etc.) This is generally a better deal than bands get at most venues in town, so your dollar goes a long way here!",
    [
      'A few things to know:',
      '- Parking is free on the street — just avoid blocking the median sidewalk across the street, and try keep it quiet coming and going - the backyard is available for hanging outside, rather than the front.',
      '- The shows are in the basement with stairs only, so it is unfortunately not fully accessible.',
      "- My dog Bosco is usually around, somewhat blissed-out on sleepy pills, he might bark when you arrive but he's a real sweetheart.",
      '- I sometimes run a water-based haze machine — but let me know if you have any respiratory concerns and I can skip it!',
      "- There's one main bathroom for guests on the main floor (there's a sign on the door).",
      '- When you get here, just enter through the front door, and then walk straight back through the kitchen to get to the basement.',
      "- ALL AGES and BYOB. There will be some free seltzers/water and light snacks, as far as alcohol/etc you can bring your own and/or maybe you'll be able to find some beers here, who's to say...",
    ].join('\n'),
    "_You're attending this private gathering at your own risk. The hosts are not responsible for any injury, loss, or damage to personal property. Please be respectful of the space, the people, and the neighbors._",
    CLOSING,
    SIGNOFF,
  ].join('\n\n');
}
