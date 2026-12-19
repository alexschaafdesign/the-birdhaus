import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import CopySummaryButton from '@/components/admin/CopySummaryButton';
import SettlementForm from '@/components/admin/SettlementForm';
import ShowTabTodos from '@/components/admin/ShowTabTodos';
import { buttonClassName } from '@/components/admin/ui';
import { getShowBandsPaidStatus } from '@/lib/bands';
import { startingSquareIncome } from '@/lib/settlement-square';
import { getTodayCentral } from '@/lib/shows';
import {
  computeSettlementSummary,
  settlementEmailSummary,
  settlementValuesFromRow,
  isSavedSettlement,
  openingSettlementValues,
  defaultSoundEngineerFee,
  FEE_INCOME_FIELDS,
  type SettlementDbRow,
  SETTLEMENT_COLUMNS,
} from '@/lib/settlements';
import { getRehearsalSettings } from '@/lib/rehearsal/settings';
import { rehearsalPromoLine } from '@/lib/rehearsal/promo';
import { SITE_URL } from '@/lib/site';

export const dynamic = 'force-dynamic';

export default async function SettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const showId = Number(id);
  if (!Number.isInteger(showId)) notFound();

  const [show] = await sql<
    {
      id: number;
      title: string;
      date: string;
      sound_engineer_name: string | null;
      door_person_name: string | null;
      photographer_id: number | null;
      walkin_count: number;
    }[]
  >`
    select id, title, date::text as date, sound_engineer_name, door_person_name, photographer_id, walkin_count from shows where id = ${showId}
  `;
  if (!show) notFound();

  // The night's door headcount: per-person RSVP check-ins from the door kiosk
  // plus anonymous walk-ins. Used to pre-fill official attendance and offered
  // as an "apply" hint in the form (mirroring the advance-sales pre-fill).
  const [{ arrived }] = await sql<{ arrived: number }[]>`
    select coalesce(sum(arrived_count), 0)::int as arrived from rsvps where show_id = ${showId}
  `;
  const doorCount = arrived + show.walkin_count;
  const doorAttendance = doorCount > 0 ? doorCount : null;

  const [settlementRow] = await sql<SettlementDbRow[]>`select ${sql(SETTLEMENT_COLUMNS)} from settlements where show_id = ${showId}`;
  const bands = await getShowBandsPaidStatus(showId);
  // Only non-excluded bands share the payout split.
  const includedBands = bands.filter((b) => !b.excluded);
  const payoutBandCount = includedBands.length;

  // Sound-engineer photos keyed by lowercased name. The settlement's engineer
  // payee is free text (settlements.sound_engineer_name), so we match it back to
  // the registry by name to show the engineer's avatar on the sheet. The payment
  // handle (Venmo etc.) rides along the same way so it's on hand when paying out.
  const engineerRows = await sql<{ name: string; photo: string | null; payment_method: string | null }[]>`
    select name, photo, payment_method from sound_engineers order by name asc
  `;
  const soundEngineerPhotos: Record<string, string> = {};
  for (const row of engineerRows) {
    if (row.photo) soundEngineerPhotos[row.name.trim().toLowerCase()] = row.photo;
  }
  // Full registry list for the settlement form's "change engineer" menu.
  const soundEngineers = engineerRows.map((row) => ({
    name: row.name,
    photo: row.photo,
    paymentMethod: row.payment_method,
  }));

  // Photographers registry — same treatment as sound engineers.
  const photographerRows = await sql<{ id: number; name: string; photo: string | null; payment_method: string | null }[]>`
    select id, name, photo, payment_method from photographers order by name asc
  `;
  // The photographer booked to shoot this show (shows.photographer_id, set on the
  // Crew tab) → their name, so a fresh settlement pre-fills the photographer payee
  // just like the sound engineer and door person do.
  const assignedPhotographerName =
    show.photographer_id != null
      ? photographerRows.find((p) => Number(p.id) === Number(show.photographer_id))?.name ?? null
      : null;
  const photographerPhotos: Record<string, string> = {};
  for (const row of photographerRows) {
    if (row.photo) photographerPhotos[row.name.trim().toLowerCase()] = row.photo;
  }
  const photographers = photographerRows.map((row) => ({
    name: row.name,
    photo: row.photo,
    paymentMethod: row.payment_method,
  }));

  // Door-person registry — same treatment as sound engineers / photographers.
  const doorPersonRows = await sql<{ name: string; photo: string | null; payment_method: string | null }[]>`
    select name, photo, payment_method from door_persons order by name asc
  `;
  const doorPersonPhotos: Record<string, string> = {};
  for (const row of doorPersonRows) {
    if (row.photo) doorPersonPhotos[row.name.trim().toLowerCase()] = row.photo;
  }
  const doorPersons = doorPersonRows.map((row) => ({
    name: row.name,
    photo: row.photo,
    paymentMethod: row.payment_method,
  }));

  // Advance ticket sales from our own purchase records (written by the Square
  // webhook): this show's lines only, refunds left out. Same figure as the Shows
  // list (lib/show-health-data). Null when no ticket was ever sold.
  const [{ sold_cents }] = await sql<{ sold_cents: number | null }[]>`
    select (case when count(*) > 0 then coalesce(sum(amount_cents) filter (where status = 'completed'), 0) end)::int as sold_cents
    from ticket_purchases where show_id = ${showId}
  `;
  const advanceTicketSalesDollars = sold_cents === null ? null : sold_cents / 100;

  // Pre-fill the payees from the show's crew (sound_engineer_name is kept in sync
  // by setShowSoundEngineers) only when no settlement exists yet.
  const savedValues = isSavedSettlement(settlementRow) ? settlementValuesFromRow(settlementRow) : null;
  const startingValues = openingSettlementValues(settlementRow, {
    expSoundEngineer: defaultSoundEngineerFee(show.date),
    soundEngineerName: show.sound_engineer_name,
    doorPersonName: show.door_person_name,
    photographerName: assignedPhotographerName,
    attendance: doorAttendance,
  });
  // Square income follows advance sales until the show, even over a saved number
  // (rules in lib/settlement-square). Form only: nothing is stored until Save.
  // The fee moves with it; an unchanged income keeps its saved (maybe edited) fee.
  const incomeSquare = startingSquareIncome({
    saved: savedValues?.incomeSquare ?? null,
    advance: advanceTicketSalesDollars,
    showDate: show.date,
    today: getTodayCentral(),
  });
  const squareFeeRate = FEE_INCOME_FIELDS.find((f) => f.incomeKeys.includes('incomeSquare'))?.rate ?? 0;
  const initialValues =
    incomeSquare === startingValues.incomeSquare
      ? startingValues
      : { ...startingValues, incomeSquare, expSquareFees: Number((incomeSquare * squareFeeRate).toFixed(2)) };

  // Copy-summary and PDF read the saved record, so only offer them once a
  // settlement has actually been recorded.
  // The rehearsal plug only while /rehearsal is public (it's a 404 until then).
  const rehearsal = savedValues ? await getRehearsalSettings() : null;
  const emailSummary = savedValues
    ? settlementEmailSummary(
        show.title,
        show.date,
        savedValues,
        computeSettlementSummary(
          savedValues,
          payoutBandCount,
          includedBands.map((b) => b.payoutOverride),
          includedBands.map((b) => b.payoutPct)
        ),
        payoutBandCount,
        rehearsal?.publicPageEnabled ? rehearsalPromoLine(SITE_URL) : null
      )
    : null;
  const pdfHref = `/api/admin/settlements/${showId}/pdf`;

  return (
    <div className="space-y-6">
      <ShowTabTodos showId={showId} keys={['bands-unpaid', 'sound-unpaid', 'photographer-unpaid']} />
      {emailSummary && (
        <div className="flex items-center justify-end gap-2">
          <CopySummaryButton text={emailSummary} />
          <a
            href={pdfHref}
            title="Download PDF"
            className={buttonClassName('secondary', 's')}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 3v13m0 0-4-4m4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 18v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            PDF
          </a>
        </div>
      )}

      <SettlementForm
        showId={showId}
        bands={bands}
        initialValues={initialValues}
        advanceTicketSalesDollars={advanceTicketSalesDollars}
        savedSquareIncome={savedValues?.incomeSquare ?? null}
        doorAttendance={doorAttendance}
        soundEngineerPhotos={soundEngineerPhotos}
        soundEngineers={soundEngineers}
        photographerPhotos={photographerPhotos}
        photographers={photographers}
        doorPersonPhotos={doorPersonPhotos}
        doorPersons={doorPersons}
      />
    </div>
  );
}
