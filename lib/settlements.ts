export type DealType = 'straight_split' | 'venue_guarantee_then_split';

export interface ExtraLineItem {
  type: 'income' | 'expense';
  label: string;
  amount: number;
}

export const NUMERIC_FIELDS = [
  'dealThreshold',
  'artistSplitPct',
  'venueRedirectPct',
  'incomeSquare',
  'incomeVenmo',
  'incomeCash',
  'expSquareFees',
  'expVenmoFees',
  'expSoundEngineer',
  'expPhotos',
  'expDoorPerson',
  'expAdPrint',
  'expAdOnline',
  'expSnacks',
  'expBeer',
  'beverageIncomeVenmo',
  'beverageIncomeCash',
] as const;

export type NumericField = (typeof NUMERIC_FIELDS)[number];

export type PayeeNameField = 'photographerName' | 'soundEngineerName' | 'doorPersonName';
export type PayeePaidField = 'photographerPaid' | 'soundPaid' | 'doorPaid';
export type PayeePaidMethodField = 'photographerPaidMethod' | 'soundPaidMethod' | 'doorPaidMethod';

// How a payout was actually made. Null = unpaid, or paid before this was tracked.
export type PaidMethod = 'cash' | 'venmo';
export const PAID_METHODS: PaidMethod[] = ['cash', 'venmo'];

export function isPaidMethod(value: unknown): value is PaidMethod {
  return value === 'cash' || value === 'venmo';
}

export type SettlementValues = {
  dealType: DealType;
  extraLineItems: ExtraLineItem[];
  notes: string | null;
  // Official attendance for the night. Null = not recorded (distinct from 0).
  attendance: number | null;
  photographerName: string | null;
  soundEngineerName: string | null;
  doorPersonName: string | null;
  soundPaid: boolean;
  photographerPaid: boolean;
  doorPaid: boolean;
  soundPaidMethod: PaidMethod | null;
  photographerPaidMethod: PaidMethod | null;
  doorPaidMethod: PaidMethod | null;
} & Record<NumericField, number>;

// The sound engineer's flat fee, pre-filled on a new settlement. It dropped
// from $150 to $125 for shows from 2027 on; earlier shows keep the old rate.
export function defaultSoundEngineerFee(showDate: string | null | undefined): number {
  return showDate && showDate < '2027-01-01' ? 150 : 125;
}

export const DEFAULT_SETTLEMENT_VALUES: SettlementValues = {
  dealType: 'venue_guarantee_then_split',
  dealThreshold: 100,
  artistSplitPct: 75,
  venueRedirectPct: 0,
  incomeSquare: 0,
  incomeVenmo: 0,
  incomeCash: 0,
  expSquareFees: 0,
  expVenmoFees: 0,
  expSoundEngineer: 125,
  expPhotos: 0,
  expDoorPerson: 0,
  expAdPrint: 0,
  expAdOnline: 0,
  expSnacks: 0,
  expBeer: 0,
  beverageIncomeVenmo: 0,
  beverageIncomeCash: 0,
  extraLineItems: [],
  notes: null,
  attendance: null,
  photographerName: null,
  soundEngineerName: null,
  doorPersonName: null,
  soundPaid: false,
  photographerPaid: false,
  doorPaid: false,
  soundPaidMethod: null,
  photographerPaidMethod: null,
  doorPaidMethod: null,
};

// Links an expense field to the payee-name field tracking who it was paid to,
// the paid-status field tracking whether they've actually been paid, and the
// paid-method field tracking how (cash/venmo), so the form/view/summary can
// render this without hardcoding the pairing.
export const PAYEE_EXPENSE_FIELDS: Array<{
  amountKey: NumericField;
  nameKey: PayeeNameField;
  paidKey: PayeePaidField;
  methodKey: PayeePaidMethodField;
  label: string;
}> = [
  {
    amountKey: 'expPhotos',
    nameKey: 'photographerName',
    paidKey: 'photographerPaid',
    methodKey: 'photographerPaidMethod',
    label: 'Photographer',
  },
  {
    amountKey: 'expSoundEngineer',
    nameKey: 'soundEngineerName',
    paidKey: 'soundPaid',
    methodKey: 'soundPaidMethod',
    label: 'Sound engineer',
  },
  {
    amountKey: 'expDoorPerson',
    nameKey: 'doorPersonName',
    paidKey: 'doorPaid',
    methodKey: 'doorPaidMethod',
    label: 'Door person',
  },
];

export const SHOW_INCOME_FIELDS: Array<{ key: NumericField; label: string }> = [
  { key: 'incomeSquare', label: 'Square' },
  { key: 'incomeVenmo', label: 'Venmo' },
  { key: 'incomeCash', label: 'Cash' },
];

// Standard processor rates used to auto-fill the fee fields from their matching
// income field(s). Flat percentage only (no per-transaction fixed fee) since this
// sheet tracks a single income total per method, not a transaction count. A fee can
// draw from more than one income field — the Venmo fee is charged on both the show's
// Venmo income and the beverage Venmo income, since both settle through the same account.
export const FEE_INCOME_FIELDS: Array<{ incomeKeys: NumericField[]; feeKey: NumericField; rate: number }> = [
  { incomeKeys: ['incomeSquare'], feeKey: 'expSquareFees', rate: 0.026 },
  { incomeKeys: ['incomeVenmo', 'beverageIncomeVenmo'], feeKey: 'expVenmoFees', rate: 0.019 },
];

export const VENUE_EXPENSE_FIELDS: Array<{ key: NumericField; label: string }> = [
  { key: 'expSquareFees', label: 'Square fees' },
  { key: 'expVenmoFees', label: 'Venmo fees' },
  { key: 'expSoundEngineer', label: 'Sound engineer' },
  { key: 'expPhotos', label: 'Photos' },
  { key: 'expDoorPerson', label: 'Door person' },
  { key: 'expAdPrint', label: 'Print ads' },
  { key: 'expAdOnline', label: 'Online ads' },
  { key: 'expSnacks', label: 'Snacks' },
  { key: 'expBeer', label: 'Beer' },
];

export const VENUE_ADDITIONAL_INCOME_FIELDS: Array<{ key: NumericField; label: string }> = [
  { key: 'beverageIncomeVenmo', label: 'Beverage income (Venmo)' },
  { key: 'beverageIncomeCash', label: 'Beverage income (cash)' },
];

export interface SettlementSummary {
  totalIncome: number;
  totalExpenses: number;
  artistPool: number;
  venueSplit: number;
  perBand: number;
  venueAdditionalIncome: number;
  venueTotalIncome: number;
  // Portion of the venue split redirected to an outside party (e.g. charity),
  // taken out after expenses. Zero when venueRedirectPct is 0.
  venueRedirect: number;
  // Total actually paid out to the (included) bands. Equals artistPool unless a
  // band's payout was overridden; then it's the sum of each band's override or
  // computed share.
  bandPayout: number;
  // artistPool − bandPayout: the leftover when bands are paid less than their
  // computed share, which flows to the venue as profit (negative if a band was
  // paid more than its share). Zero when no overrides are set.
  bandPayoutSavings: number;
  venueNet: number;
}

// `bandPayoutOverrides` is the per-band manual dollar adjustment for the
// *included* bands only — one entry per band, null where the band is paid exactly
// what it's due. `bandPayoutPcts` is the parallel per-band *percentage of the
// artist pool* (e.g. 50 for a 50% share) that sets what the band is due, null
// where the band takes the even split. The two coexist: the percentage drives the
// due amount and the override, when set, is the amount actually paid (its
// difference from the due amount is the venue's saving). When both are omitted
// (or all null) every band
// takes the even per-band share, so bandPayout equals artistPool and there are no
// savings. When a band is paid less than the even share the difference is added to
// the venue net as profit (and a band paid more reduces it), matching how the
// venue keeps the remainder in practice — so an uneven split whose percentages sum
// to 100 distributes the whole pool with zero savings, while a sum under 100 leaves
// the remainder with the venue.
export function computeSettlementSummary(
  values: SettlementValues,
  bandCount: number,
  bandPayoutOverrides?: (number | null)[],
  bandPayoutPcts?: (number | null)[]
): SettlementSummary {
  const extraIncome = values.extraLineItems
    .filter((item) => item.type === 'income')
    .reduce((sum, item) => sum + item.amount, 0);
  const extraExpense = values.extraLineItems
    .filter((item) => item.type === 'expense')
    .reduce((sum, item) => sum + item.amount, 0);

  const totalIncome = values.incomeSquare + values.incomeVenmo + values.incomeCash + extraIncome;
  const totalExpenses =
    values.expSquareFees +
    values.expVenmoFees +
    values.expSoundEngineer +
    values.expPhotos +
    values.expDoorPerson +
    values.expAdPrint +
    values.expAdOnline +
    values.expSnacks +
    values.expBeer +
    extraExpense;
  const venueAdditionalIncome = values.beverageIncomeVenmo + values.beverageIncomeCash;

  let artistPool: number;
  let venueSplit: number;
  if (values.dealType === 'venue_guarantee_then_split') {
    const guarantee = Math.min(totalIncome, values.dealThreshold);
    const remainder = totalIncome - guarantee;
    artistPool = remainder * (values.artistSplitPct / 100);
    venueSplit = guarantee + (remainder - artistPool);
  } else {
    artistPool = totalIncome * (values.artistSplitPct / 100);
    venueSplit = totalIncome - artistPool;
  }

  const perBand = bandCount > 0 ? artistPool / bandCount : 0;
  // Each included band is paid its fixed override, else its percentage of the
  // pool, else the even per-band share. With no per-band info (both arrays
  // undefined or empty — e.g. a show with no bands to divide among) this stays at
  // artistPool, so savings are 0.
  const bandShareAt = (i: number): number => {
    const override = bandPayoutOverrides?.[i];
    if (override !== undefined && override !== null) return override;
    const pct = bandPayoutPcts?.[i];
    if (pct !== undefined && pct !== null) return artistPool * (pct / 100);
    return perBand;
  };
  const hasOverrideInfo =
    (bandPayoutOverrides !== undefined && bandPayoutOverrides.length > 0) ||
    (bandPayoutPcts !== undefined && bandPayoutPcts.length > 0);
  const bandPayout = hasOverrideInfo
    ? Array.from({ length: bandCount }, (_, i) => bandShareAt(i)).reduce((sum, share) => sum + share, 0)
    : artistPool;
  // Round to cents so the float dust from an even split (e.g. $100 / 3) doesn't
  // register as a stray sub-penny "saving".
  const bandPayoutSavings = Math.round((artistPool - bandPayout) * 100) / 100;
  const venueTotalIncome = venueSplit + venueAdditionalIncome;
  // Redirect is a share of the venue split sent to an outside party, deducted
  // after expenses — the venue covers costs first, then donates from what's left.
  const venueRedirect = venueSplit * (values.venueRedirectPct / 100);
  // Anything a band declines from its share stays with the venue as profit.
  const venueNet = venueTotalIncome - totalExpenses - venueRedirect + bandPayoutSavings;

  return {
    totalIncome,
    totalExpenses,
    artistPool,
    venueSplit,
    perBand,
    venueAdditionalIncome,
    venueTotalIncome,
    venueRedirect,
    bandPayout,
    bandPayoutSavings,
    venueNet,
  };
}

// What a band is *due* from the pool, before any manual dollar adjustment: its
// percentage of the artist pool, or the even per-band share when it has no
// percentage set.
export function bandDue(summary: SettlementSummary, payoutPct: number | null): number {
  if (payoutPct !== null) return summary.artistPool * (payoutPct / 100);
  return summary.perBand;
}

// The dollar amount a single band is actually paid: the manual override when set,
// otherwise what they're due. Mirrors `bandShareAt` inside computeSettlementSummary
// so the settlement page and PDF display exactly what the totals were built from.
export function bandShare(
  summary: SettlementSummary,
  payoutOverride: number | null,
  payoutPct: number | null
): number {
  if (payoutOverride !== null) return payoutOverride;
  return bandDue(summary, payoutPct);
}

export function formatCurrency(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

export function formatPct(value: number): string {
  return Number(value.toFixed(2)).toString();
}

export function dealTermsLabel(values: Pick<SettlementValues, 'dealType' | 'artistSplitPct' | 'dealThreshold'>): string {
  const splitLabel = `${formatPct(values.artistSplitPct)}/${formatPct(100 - values.artistSplitPct)} split`;
  if (values.dealType === 'venue_guarantee_then_split') {
    return `${formatCurrency(values.dealThreshold)} venue guarantee, then ${splitLabel}`;
  }
  return splitLabel;
}

// Plain-text settlement summary for pasting into a band-facing email, alongside
// the PDF attachment. Deliberately short — the headline money figures only.
// `promo` (the rehearsal-space line, when /rehearsal is public) goes last,
// after a blank line.
export function settlementEmailSummary(
  showTitle: string,
  showDate: string | null,
  values: SettlementValues,
  summary: SettlementSummary,
  bandCount: number,
  promo: string | null = null
): string {
  // showDate is a plain 'YYYY-MM-DD' string; the local-midnight suffix avoids the
  // UTC off-by-one-day shift toLocaleDateString would otherwise introduce.
  const dateLabel = showDate
    ? new Date(`${showDate}T00:00:00`).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : null;

  // Grouped to mirror the PDF's ordering: the artists' numbers first, the
  // venue's own accounting second.
  const lines = [
    `The Birdhaus — ${showTitle}${dateLabel ? ` · ${dateLabel}` : ''}`,
    dealTermsLabel(values),
    '',
    'For the artists',
    `Total income: ${formatCurrency(summary.totalIncome)}`,
    `Artist split: ${formatCurrency(summary.artistPool)}`,
    `Per band (${bandCount || 0}): ${formatCurrency(summary.perBand)}`,
    '',
    'Venue accounting',
    `Total venue expenses: ${formatCurrency(summary.totalExpenses)}`,
    `Venue split: ${formatCurrency(summary.venueSplit)}`,
  ];
  if (summary.venueRedirect !== 0) {
    lines.push(`Venue redirect (${formatPct(values.venueRedirectPct)}%): −${formatCurrency(summary.venueRedirect)}`);
  }
  lines.push(`Venue net: ${formatCurrency(summary.venueNet)}`);
  if (promo) lines.push('', promo);

  return lines.join('\n');
}

// Every settlements column a query returns. Listed, never `*`: through Neon's
// pooler a `select *` keeps returning the old shape from a cached prepared
// statement after a migration adds a column, and fails ("cached plan must not
// change result type") — see CLAUDE.md. Use as ${sql(SETTLEMENT_COLUMNS)}; in a
// join with shows (which shares created_at, updated_at and the payee-name
// columns) qualify them: ${sql(SETTLEMENT_COLUMNS.map((c) => `s.${c}`))}.
export const SETTLEMENT_COLUMNS = [
  'show_id', 'deal_type', 'deal_threshold', 'artist_split_pct', 'income_square', 'income_venmo',
  'income_cash', 'exp_square_fees', 'exp_venmo_fees', 'exp_sound_engineer', 'exp_photos',
  'exp_door_person', 'exp_ad_print', 'exp_ad_online', 'exp_snacks', 'exp_beer',
  'beverage_income_venmo', 'beverage_income_cash', 'extra_line_items', 'notes', 'created_at',
  'updated_at', 'photographer_name', 'sound_engineer_name', 'venue_redirect_pct', 'sound_paid',
  'photographer_paid', 'sound_paid_method', 'photographer_paid_method', 'attendance',
  'door_person_name', 'door_paid', 'door_paid_method', 'paid_flags_only',
];

// Shape of a settlements row (SETTLEMENT_COLUMNS) — numeric columns come back as
// strings from postgres.js since they're arbitrary-precision `numeric`.
export interface SettlementDbRow {
  deal_type: string;
  deal_threshold: string;
  artist_split_pct: string;
  venue_redirect_pct: string;
  income_square: string;
  income_venmo: string;
  income_cash: string;
  exp_square_fees: string;
  exp_venmo_fees: string;
  exp_sound_engineer: string;
  exp_photos: string;
  exp_door_person: string;
  exp_ad_print: string;
  exp_ad_online: string;
  exp_snacks: string;
  exp_beer: string;
  beverage_income_venmo: string;
  beverage_income_cash: string;
  extra_line_items: ExtraLineItem[];
  notes: string | null;
  attendance: number | null;
  photographer_name: string | null;
  sound_engineer_name: string | null;
  door_person_name: string | null;
  sound_paid: boolean;
  photographer_paid: boolean;
  door_paid: boolean;
  sound_paid_method: string | null;
  photographer_paid_method: string | null;
  door_paid_method: string | null;
  // Only holds paid flags; never saved through the Settlement tab.
  paid_flags_only: boolean;
}

export function settlementValuesFromRow(row: SettlementDbRow): SettlementValues {
  return {
    dealType: row.deal_type as DealType,
    dealThreshold: Number(row.deal_threshold),
    artistSplitPct: Number(row.artist_split_pct),
    venueRedirectPct: Number(row.venue_redirect_pct),
    incomeSquare: Number(row.income_square),
    incomeVenmo: Number(row.income_venmo),
    incomeCash: Number(row.income_cash),
    expSquareFees: Number(row.exp_square_fees),
    expVenmoFees: Number(row.exp_venmo_fees),
    expSoundEngineer: Number(row.exp_sound_engineer),
    expPhotos: Number(row.exp_photos),
    expDoorPerson: Number(row.exp_door_person),
    expAdPrint: Number(row.exp_ad_print),
    expAdOnline: Number(row.exp_ad_online),
    expSnacks: Number(row.exp_snacks),
    expBeer: Number(row.exp_beer),
    beverageIncomeVenmo: Number(row.beverage_income_venmo),
    beverageIncomeCash: Number(row.beverage_income_cash),
    extraLineItems: row.extra_line_items ?? [],
    notes: row.notes,
    attendance: row.attendance,
    photographerName: row.photographer_name,
    soundEngineerName: row.sound_engineer_name,
    doorPersonName: row.door_person_name,
    soundPaid: row.sound_paid,
    photographerPaid: row.photographer_paid,
    doorPaid: row.door_paid,
    soundPaidMethod: isPaidMethod(row.sound_paid_method) ? row.sound_paid_method : null,
    photographerPaidMethod: isPaidMethod(row.photographer_paid_method) ? row.photographer_paid_method : null,
    doorPaidMethod: isPaidMethod(row.door_paid_method) ? row.door_paid_method : null,
  };
}

// A settlement someone has actually saved. A row made only to hold paid flags
// (ticked from the Shows list first) counts as no settlement yet.
export function isSavedSettlement<T extends Pick<SettlementDbRow, 'paid_flags_only'>>(
  row: T | null | undefined,
): row is T {
  return Boolean(row) && !row!.paid_flags_only;
}

// What the Settlement form opens with: the saved settlement, else the standard
// values plus the show's prefill (crew, fee, attendance), keeping any paid flags
// already ticked.
export function openingSettlementValues(
  row: SettlementDbRow | null | undefined,
  prefill: Partial<SettlementValues>,
): SettlementValues {
  if (isSavedSettlement(row)) return settlementValuesFromRow(row);
  const fresh = { ...DEFAULT_SETTLEMENT_VALUES, ...prefill };
  if (!row) return fresh;
  const { soundPaid, photographerPaid, doorPaid, soundPaidMethod, photographerPaidMethod, doorPaidMethod } =
    settlementValuesFromRow(row);
  return { ...fresh, soundPaid, photographerPaid, doorPaid, soundPaidMethod, photographerPaidMethod, doorPaidMethod };
}

// The deal in force for a show: the saved one, else the standard deal.
export function dealForShow(
  row: Pick<SettlementDbRow, 'paid_flags_only' | 'deal_type' | 'deal_threshold' | 'artist_split_pct'> | null | undefined,
): Pick<SettlementValues, 'dealType' | 'dealThreshold' | 'artistSplitPct'> {
  if (!isSavedSettlement(row)) {
    const { dealType, dealThreshold, artistSplitPct } = DEFAULT_SETTLEMENT_VALUES;
    return { dealType, dealThreshold, artistSplitPct };
  }
  return {
    dealType: row.deal_type as DealType,
    dealThreshold: Number(row.deal_threshold),
    artistSplitPct: Number(row.artist_split_pct),
  };
}
