// The starting text for "Email non-buyers" (RSVPs tab): asks RSVPs who haven't
// donated in advance to do so, with the numbers as they stand when the email is
// composed. When RSVP guests are at or over the cap it says so; that's the
// "more free RSVPs than room" case this was written for. The admin edits it
// freely before sending; {name} and {link} are filled per person at send
// (lib/rsvp-blast). No imports, so the client composer can use it.

export type NonBuyerTemplateInput = {
  showTitle: string;
  // 'YYYY-MM-DD'
  showDate: string;
  rsvpGuests: number;
  // The show's online cap, null when uncapped.
  cap: number | null;
  // Heads already counted toward the cap (tickets sold + credited RSVPs).
  counted: number;
};

function dateLabel(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function nonBuyerTemplate({ showTitle, showDate, rsvpGuests, cap, counted }: NonBuyerTemplateInput): {
  subject: string;
  message: string;
} {
  const intro = `Hi {name},\n\nYou RSVP'd to ${showTitle} at the Birdhaus on ${dateLabel(showDate)}, but haven't donated in advance yet.`;

  let why: string;
  let soldOut = '';
  if (cap === null) {
    why = "A free RSVP doesn't hold a spot, but an advance donation does:";
  } else {
    const left = Math.max(0, cap - counted);
    const open = `${plural(left, 'spot')} ${left === 1 ? 'is' : 'are'} still open online`;
    why =
      rsvpGuests >= cap
        ? `More people have RSVP'd than we have room for (${rsvpGuests} RSVP'd for ${cap} spots). That's usually fine, since not everyone who RSVPs comes, but it means a free RSVP doesn't hold a spot. An advance donation does, and ${open}:`
        : `A free RSVP doesn't hold a spot, but an advance donation does, and ${open}:`;
    soldOut = `Once advance donations reach ${cap}, the show is sold out online. `;
  }

  const door =
    "If you'd rather not donate in advance, you can still come and pay what you can at the door. Entry is first come, first served, so we can't promise there'll be room.";

  return {
    subject: `${showTitle}: donate in advance to guarantee your spot`,
    message: [intro, why, '{link}', `${soldOut}${door}`, 'Thanks!'].join('\n\n'),
  };
}
