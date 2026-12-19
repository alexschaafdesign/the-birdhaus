// Venmo pay links: confirmed rehearsals, and the door sign's QR code. PURE: tested.
//
// Memo: "RH-261114 · Band Name" (the catalogue id already carries the b/c
// suffix for a second booking that day). The link prefills recipient, amount
// and memo where Venmo honours it; emails always print the same three things
// as text too, so a link that doesn't prefill (decision 11) still works.

const MAX_MEMO = 140;

export function venmoMemo(catalogueId: string, name: string, max = MAX_MEMO): string {
  const memo = `${catalogueId} · ${name.replace(/\s+/g, ' ').trim()}`;
  return memo.length > max ? `${memo.slice(0, max - 1).trimEnd()}…` : memo;
}

export function venmoAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}

// `cents` null leaves the amount for the person paying to fill in.
export function venmoPayUrl(handle: string, cents: number | null, memo: string): string {
  const h = handle.replace(/^@/, '');
  const q = new URLSearchParams({ txn: 'pay', ...(cents === null ? {} : { amount: venmoAmount(cents) }), note: memo });
  return `https://venmo.com/${encodeURIComponent(h)}?${q.toString().replace(/\+/g, '%20')}`;
}
