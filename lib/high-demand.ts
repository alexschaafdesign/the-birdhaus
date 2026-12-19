// "More RSVPs than room": a capped show that isn't sold out, where RSVP guests
// already reach the cap. Free RSVPs don't count toward the cap (only advance
// donations do, lib/shows getTicketAvailability), so at this point an RSVP no
// longer says much about getting in, and the site leans on donating:
//   - show page RSVP form and /tickets: a callout with the spots left online;
//   - RSVP confirmation email: a stronger donate paragraph;
//   - admin RSVPs tab: a note and the non-buyers email.
// No toggle: it turns on and off with the numbers. Pure, so client code uses it too.

export function isHighDemand({
  limit,
  effective,
  rsvpGuests,
}: {
  limit: number | null;
  // Heads counted toward the cap (online tickets + credited RSVPs).
  effective: number;
  rsvpGuests: number;
}): boolean {
  return limit !== null && effective < limit && rsvpGuests >= limit;
}
