// What the Settlement tab's Square income starts at, given the last saved
// number and the show's current advance ticket sales (dollars; null = no ticket
// was ever sold through Square).
//
// - Nothing saved yet: advance sales.
// - Before the show: advance sales, even over a saved number, so it can't go stale.
// - Show day: advance sales, unless more than that is already saved. Door card
//   sales get added to this field on the night, and must not be wiped.
// - After the show: the saved number stays (the form still offers "apply").
//
// Dates are YYYY-MM-DD venue days.
export function startingSquareIncome(v: {
  saved: number | null;
  advance: number | null;
  showDate: string;
  today: string;
}): number {
  if (v.saved === null) return v.advance ?? 0;
  if (v.advance === null || v.today > v.showDate) return v.saved;
  if (v.today === v.showDate) return Math.max(v.saved, v.advance);
  return v.advance;
}
