// The public /rehearsal page's built-in copy, used wherever the matching
// Settings field is blank. Shared with the admin form, which shows it as the
// placeholder so Alex can see what's live before writing over it. PURE.

export const DEFAULT_HEADLINE = 'A rehearsal room run by musicians, not a property company.';

export const DEFAULT_INTRO =
  'The Birdhaus basement is where we put on shows, and the rest of the week it’s a rehearsal room: a real room with a backline, in South Minneapolis.\n\nNo lockout contract, no front desk, no fluorescent hallway of identical boxes. Tell me about your band and I’ll get back to you myself.';

// One point per line: "Heading — detail" (an en/em dash or " - " splits them).
export const DEFAULT_WHY = [
  'A room with shows in its walls — the same basement bands play Birdhaus shows in, not a converted storage unit.',
  'The gear’s already here — backline in the room, so you bring your instruments and play.',
  'Book how you actually rehearse — one night, every week, every other week or monthly. No lockout lease, no membership.',
  'A person, not a front desk — I read every request and answer it myself.',
].join('\n');

export interface WhyPoint {
  heading: string;
  detail: string;
}

export function whyPoints(text: string): WhyPoint[] {
  return text
    .split('\n')
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(.+?)\s+[—–-]\s+(.+)$/);
      if (!m) return { heading: line, detail: '' };
      const detail = m[2].trim();
      return { heading: m[1].trim(), detail: detail.charAt(0).toUpperCase() + detail.slice(1) };
    });
}

export function paragraphs(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}
