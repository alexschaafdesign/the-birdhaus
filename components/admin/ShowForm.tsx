'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { type BandMatch, type TwinSceneBandOption } from './BandNameInput';
import { joinBandEmails, splitBandEmails } from '@/lib/band-emails';
import LineupEditor from './LineupEditor';
import AddBandModal from './AddBandModal';
import EmailPreviewModal from './EmailPreviewModal';
import ConfirmationEmailEditor from './ConfirmationEmailEditor';
import PhotographerNameInput, { type PhotographerMatch } from './PhotographerNameInput';
import ImageUploadField from './ImageUploadField';
import { FORM } from '@/components/night/form';
import { Panel as Section, TodoMark, PageHeader, ADMIN_TYPE, FIELD_INLINE, StatusMark, buttonClassName } from './ui';
import { downscaleImage } from '@/lib/downscale-image';
import { SITE_URL } from '@/lib/site';
import { isLineupTitle, lineupTitle } from '@/lib/catalogue';

const inputClass = FORM.field;

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Normalizes a loosely-typed door/show time (e.g. "7", "7:30", "7pm", "19:00")
// into the "h:mmam/pm" format used throughout the site. Bare hours with no
// am/pm default to pm since doors/show times are always in the evening.
// Anything it can't confidently parse is left untouched.
function formatShowTime(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return trimmed;

  const match = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/i);
  if (!match) return trimmed;

  let hour = parseInt(match[1], 10);
  const minute = match[2] ?? '00';
  if (hour > 23 || Number(minute) > 59) return trimmed;

  const explicitMeridiem = match[3]?.toLowerCase();
  let meridiem: 'am' | 'pm';

  if (explicitMeridiem) {
    meridiem = explicitMeridiem.startsWith('a') ? 'am' : 'pm';
  } else if (hour >= 13) {
    // 24-hour input, e.g. "19:00"
    meridiem = 'pm';
    hour -= 12;
  } else if (hour === 0) {
    meridiem = 'am';
    hour = 12;
  } else {
    meridiem = 'pm';
  }

  if (hour > 12) hour -= 12;
  if (hour === 0) hour = 12;

  return `${hour}:${minute.padStart(2, '0')}${meridiem}`;
}

// Accepts a bare YouTube video ID or a full URL (watch, youtu.be, embed,
// shorts — with or without extra query params like &t= or &list=) and
// normalizes it down to the bare ID used for embedding. Anything it doesn't
// recognize as a YouTube URL is left untouched, so a raw ID passes through.
function extractYoutubeId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return trimmed;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return trimmed;
  }

  const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    return url.pathname.slice(1).split('/')[0] || trimmed;
  }
  if (host === 'youtube.com' || host === 'music.youtube.com') {
    const v = url.searchParams.get('v');
    if (v) return v;
    const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/);
    if (match) return match[1];
  }

  return trimmed;
}

interface Band {
  bandId: number | null;
  name: string;
  instagram: string;
  bio: string;
  photo: string;
  // The set's free-text note (show_bands.notes); '' = none.
  notes: string;
  // How it's billed on this show only (show_bands.billed_as), e.g. a solo set
  // "Alex Schaaf (Yellow Ostrich)"; '' = the band's name.
  billedAs: string;
  // Contact + payout from the band's profile (Crew tab only). Saved
  // to the profile after the lineup saves; saved* is the loaded baseline so
  // only an actual change is sent.
  email: string;
  payout: string;
  savedEmail: string;
  savedPayout: string;
}

interface Video {
  youtube: string;
  title: string;
  // Positions within `form.bands` that this video features — a set can involve
  // more than one band (e.g. a collaborative performance).
  bandIndexes: number[];
}

// One gallery photo: its URL plus the registry photographer it's credited to
// (null = uncredited). Mirrors lib/shows' ShowPhoto.
interface PhotoEntry {
  url: string;
  photographerId: number | null;
  // The set this photo is from, as a position in `form.bands` (like a video's
  // bandIndexes); absent = night-level. The server resolves it to a bandId.
  bandIndex?: number;
}

// Sound-engineer statuses from the API, kept in sync with lib/sound-engineers.ts.
// The engineer roster/status is edited on the Crew tab now; this type is retained
// only for the initialValues shape the page still passes.
type SoundEngineerStatus = 'confirmed' | 'asked' | 'declined';

export interface ShowFormInitialValues {
  id?: number;
  slug?: string;
  // The night's public id and URL segment (/shows/BH-…), minted by the DB.
  catalogueId?: string;
  status?: 'scheduled' | 'cancelled' | 'postponed';
  // A postponed show's replacement night.
  rescheduledTo?: { id: number; catalogueId: string; date: string } | null;
  title?: string;
  date?: string;
  doorsTime?: string | null;
  showTime?: string | null;
  flyer?: string | null;
  bands?:
    | Array<{
        name: string;
        instagram?: string;
        bio?: string;
        photo?: string;
        bandId?: number;
        notes?: string;
        billedAs?: string;
        email?: string | null;
        payout?: string | null;
      }>
    | string[];
  description?: string | null;
  photographer?: { name: string; instagram?: string } | null;
  doorPersonName?: string | null;
  ticketUrl?: string | null;
  externalTicketUrl?: string | null;
  ticketLimit?: number | null;
  confirmationNote?: string | null;
  rsvpEmailSubject?: string | null;
  rsvpEmailBody?: string | null;
  donationEmailSubject?: string | null;
  donationEmailBody?: string | null;
  rsvpForm?: boolean;
  videos?: Array<{ youtube: string; title: string; bandIds?: number[] }>;
  audio?: Array<{ bandcamp: string; title: string; bandId?: number }>;
  // Per-photo entries. photographerName is resolved server-side (from the
  // registry) purely for display next to each thumbnail; only the id is saved.
  // Legacy string[] rows are accepted and treated as uncredited.
  photos?: Array<
    string | { url: string; photographerId?: number | null; photographerName?: string | null; bandId?: number }
  >;
  // Registry photographer booked to shoot this show (shows.photographer_id).
  // Name is resolved server-side for display in the picker.
  assignedPhotographerId?: number | null;
  assignedPhotographerName?: string | null;
  photoFolder?: string | null;
  photoCredit?: string | null;
  content?: string;
  announced?: boolean;
  targetBandCount?: number;
  advanceSent?: boolean;
  needsSoundEngineer?: boolean;
  titleInLists?: boolean;
  soundEngineers?: Array<{ soundEngineerId?: number | null; name: string; status: SoundEngineerStatus }>;
  squareItemId?: string | null;
  squareImageId?: string | null;
  squareLinks?: Array<{ tierLabel: string; amountCents: number; url: string | null }>;
  // Completed advance-ticket sales so far (0 until Square is set up).
  ticketsSold?: number;
  // The doors / music times read off the show's schedule (see
  // lib/schedule-board timesFromSchedule). Where one is set, the schedule is
  // where that time lives: the field shows it read-only, and a save writes it.
  scheduleTimes?: { doorsTime: string | null; showTime: string | null };
  // The series this night is part of (show_series), each with its "Night N".
  series?: Array<{ seriesId: number; nightNumber: number | null }>;
}

interface FormState {
  slug: string;
  slugTouched: boolean;
  title: string;
  // false = the title follows the lineup (lineupTitle) until it's edited.
  titleTouched: boolean;
  // The home and series lists show the title instead of the band names.
  titleInLists: boolean;
  date: string;
  doorsTime: string;
  showTime: string;
  flyer: string;
  bands: Band[];
  description: string;
  ticketUrl: string;
  externalTicketUrl: string;
  // How the show sells advance tickets (see initTicketMode). Saving sends
  // ticketUrl / externalTicketUrl to match it, so only one is ever live.
  ticketMode: TicketMode;
  // Online ticket cap as a string ('' = no cap) so the input can be cleared.
  ticketLimit: string;
  // Added to this show's RSVP and donation confirmation emails.
  confirmationNote: string;
  // The show's own full emails. A null body = the standard email.
  rsvpEmailSubject: string;
  rsvpEmailBody: string | null;
  donationEmailSubject: string;
  donationEmailBody: string | null;
  videos: Video[];
  // Gallery photos with their per-photo photographer credit (id only; name is
  // cached separately for display). Uploading is the only way to add.
  photos: PhotoEntry[];
  // The photographer newly uploaded photos are credited to, and the target for
  // click-to-recredit. Not persisted on its own — it just drives new entries.
  activePhotographer: { id: number | null; name: string };
  // id → display name cache for showing credits without a lookup per render.
  photographerNames: Record<number, string>;
  announced: boolean;
  targetBandCount: number;
  advanceSent: boolean;
  // Opt-in: puts the show in the sound-coverage queue and emails that crew.
  needsSoundEngineer: boolean;
  status: 'scheduled' | 'cancelled' | 'postponed';
  // Series memberships. Strings so the select / number input can be cleared;
  // a row with no series picked is dropped on save.
  series: Array<{ seriesId: string; nightNumber: string }>;
}

// How a show sells advance tickets. Not stored on its own: it's read off the
// columns. 'square' = our /tickets page (shows.ticket_url, set by the Square
// setup route); 'external' = a promoter's link (external_ticket_url); 'none' =
// RSVP / door only. 'legacy' is an older hand-pasted ticket_url (a Square
// Dashboard link, say): kept as is until another mode is picked.
type TicketMode = 'none' | 'square' | 'external' | 'legacy';

const TICKET_MODES: Array<{ value: Exclude<TicketMode, 'legacy'>; label: string; hint: string }> = [
  { value: 'none', label: 'None', hint: 'RSVP only. Pay at the door.' },
  { value: 'square', label: 'Birdhaus (Square)', hint: 'Donation tiers on our own tickets page.' },
  { value: 'external', label: 'Outside promoter', hint: 'Their ticket link, in place of the RSVP form.' },
];

function initTicketMode(initial: ShowFormInitialValues | undefined): TicketMode {
  const ticketUrl = initial?.ticketUrl?.trim() ?? '';
  if (initial?.externalTicketUrl?.trim()) return 'external';
  if (ticketUrl && initial?.squareItemId && ticketUrl.endsWith('/tickets')) return 'square';
  if (ticketUrl) return 'legacy';
  // Includes Square set up but turned off: picking Square offers "Turn tickets on".
  return 'none';
}

function formatDollars(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

const EMPTY_CONTACT = { email: '', payout: '', savedEmail: '', savedPayout: '' };

function emptyBand(): Band {
  return { ...EMPTY_CONTACT, bandId: null, name: '', instagram: '', bio: '', photo: '', notes: '', billedAs: '' };
}

// The lineup name as billed on this show.
function billedName(band: Pick<Band, 'name' | 'billedAs'>): string {
  return band.billedAs.trim() || band.name;
}

// The lineup always shows at least bill-size rows: unfilled ones are empty
// slots (name ''), which the save drops like any blank band.
function padSlots(bands: Band[], target: number): Band[] {
  if (bands.length >= target) return bands;
  return [...bands, ...Array.from({ length: target - bands.length }, emptyBand)];
}

// Moves one lineup position and returns where every old position lands, so
// position-based tags (videos, photos) can follow their band.
function reorderMap(length: number, from: number, to: number): number[] {
  const order = Array.from({ length }, (_, i) => i);
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved);
  const newIndexOf: number[] = [];
  order.forEach((oldIndex, newIndex) => {
    newIndexOf[oldIndex] = newIndex;
  });
  return newIndexOf;
}

// Which tab of the show workspace this form is rendered in. Each tab shows only
// its own sections and saves only its own fields (PATCH is partial), so two
// tabs can never overwrite each other's edits. Absent = the full form (create).
// The Overview holds the basics, the lineup and tickets (one form, one Save).
export type ShowFormSection = 'overview' | 'archive';
type FormPart = 'overview' | 'lineup' | 'tickets' | 'archive';

// The PATCH fields each section owns.
const SECTION_FIELDS: Record<ShowFormSection, string[]> = {
  overview: [
    'title', 'titleInLists', 'slug', 'date', 'doorsTime', 'showTime', 'flyer', 'status',
    'advanceSent', 'bands', 'targetBandCount', 'description', 'series',
    // Tickets, at the bottom of the Overview.
    'ticketUrl', 'externalTicketUrl', 'ticketLimit', 'rsvpForm', 'confirmationNote',
    'rsvpEmailSubject', 'rsvpEmailBody', 'donationEmailSubject', 'donationEmailBody',
  ],
  // Not 'announced': an existing show is announced from the workspace header
  // (AnnounceButton), which saves at once. Sending it here would let a form
  // loaded before announcing quietly unannounce the show on Save.
  // The Archive tab: the night's videos and photos.
  archive: ['videos', 'photos'],
};

function initFormState(initial: ShowFormInitialValues | undefined, isPast: boolean): FormState {
  const bands = (initial?.bands ?? []).map((b) =>
    typeof b === 'string'
      ? { ...EMPTY_CONTACT, bandId: null, name: b, instagram: '', bio: '', photo: '', notes: '', billedAs: '' }
      : {
          bandId: b.bandId ?? null,
          name: b.name,
          instagram: b.instagram ?? '',
          bio: b.bio ?? '',
          photo: b.photo ?? '',
          notes: b.notes ?? '',
          billedAs: b.billedAs ?? '',
          email: b.email ?? '',
          payout: b.payout ?? '',
          savedEmail: b.email ?? '',
          savedPayout: b.payout ?? '',
        }
  );

  const existingVideos: Video[] = (initial?.videos ?? []).map((v) => ({
    youtube: v.youtube,
    title: v.title,
    // Reverse-map each stored bandId back to a position in the bands list
    // above so the pickers pre-select correctly. Bands no longer in this
    // show's lineup are dropped.
    bandIndexes: (v.bandIds ?? [])
      .map((id) =>
        (initial?.bands ?? []).findIndex((b) => typeof b !== 'string' && b.bandId === Number(id))
      )
      .filter((idx) => idx >= 0),
  }));

  // For a past show that has no videos yet, seed one empty video row per band
  // (pre-tagged to that band) so filling in the recap is a matter of pasting
  // links, not adding rows one at a time. Blank rows are dropped on save, and
  // "+ add video" still works for shows that need more.
  const videos: Video[] =
    isPast && existingVideos.length === 0 && bands.length > 0
      ? bands.map((_, i) => ({ youtube: '', title: '', bandIndexes: [i] }))
      : existingVideos;

  const savedTitle = initial?.title ?? '';
  return {
    slug: initial?.slug ?? '',
    slugTouched: Boolean(initial?.slug),
    title: savedTitle,
    // A saved title that isn't the lineup spelled out was written by hand: keep
    // it. One saved in the older "A, B, and C" form still follows the lineup.
    titleTouched: Boolean(savedTitle) && !isLineupTitle(savedTitle, bands.map(billedName)),
    titleInLists: initial?.titleInLists ?? false,
    date: initial?.date ?? '',
    doorsTime: initial?.scheduleTimes?.doorsTime ?? initial?.doorsTime ?? '',
    showTime: initial?.scheduleTimes?.showTime ?? initial?.showTime ?? '',
    flyer: initial?.flyer ?? '',
    bands: padSlots(bands, initial?.targetBandCount ?? 3),
    description: initial?.description ?? '',
    ticketUrl: initial?.ticketUrl ?? '',
    externalTicketUrl: initial?.externalTicketUrl ?? '',
    ticketMode: initTicketMode(initial),
    ticketLimit:
      initial?.ticketLimit === null || initial?.ticketLimit === undefined
        ? ''
        : String(initial.ticketLimit),
    confirmationNote: initial?.confirmationNote ?? '',
    rsvpEmailSubject: initial?.rsvpEmailSubject ?? '',
    rsvpEmailBody: initial?.rsvpEmailBody ?? null,
    donationEmailSubject: initial?.donationEmailSubject ?? '',
    donationEmailBody: initial?.donationEmailBody ?? null,
    videos,
    photos: (initial?.photos ?? []).map((p) => {
      if (typeof p === 'string') return { url: p, photographerId: null };
      // Same reverse-map as videos: a tag for a band no longer in the lineup
      // has no position, so it falls back to night-level.
      const bandIndex =
        p.bandId == null
          ? -1
          : (initial?.bands ?? []).findIndex((b) => typeof b !== 'string' && b.bandId === Number(p.bandId));
      return {
        url: p.url,
        photographerId: p.photographerId ?? null,
        ...(bandIndex >= 0 ? { bandIndex } : {}),
      };
    }),
    // Uploads default to crediting the show's assigned photographer (set on the
    // Crew tab); the photographer booking itself lives there now.
    activePhotographer: {
      id: initial?.assignedPhotographerId ?? null,
      name: initial?.assignedPhotographerName ?? '',
    },
    photographerNames: (initial?.photos ?? []).reduce<Record<number, string>>(
      (acc, p) => {
        if (typeof p !== 'string' && p.photographerId != null && p.photographerName) {
          acc[p.photographerId] = p.photographerName;
        }
        return acc;
      },
      initial?.assignedPhotographerId != null && initial?.assignedPhotographerName
        ? { [initial.assignedPhotographerId]: initial.assignedPhotographerName }
        : {}
    ),
    announced: initial?.announced ?? false,
    targetBandCount: initial?.targetBandCount ?? 3,
    advanceSent: initial?.advanceSent ?? false,
    needsSoundEngineer: initial?.needsSoundEngineer ?? false,
    status: initial?.status ?? 'scheduled',
    series: (initial?.series ?? []).map((m) => ({
      seriesId: String(m.seriesId),
      nightNumber: m.nightNumber != null ? String(m.nightNumber) : '',
    })),
  };
}

export default function ShowForm({
  mode,
  initialValues,
  isPast,
  nightDate,
  embedded = false,
  section,
  todos = {},
}: {
  mode: 'create' | 'edit';
  // The workspace tab this form is in (see ShowFormSection); absent = everything.
  section?: ShowFormSection;
  initialValues?: ShowFormInitialValues;
  // "Past" is the show page's rule (lib/shows getNightDateCentral: a night
  // lasts until 5am America/Chicago the morning after), worked out on the
  // server, never in the browser's time zone. isPast is the saved date's
  // answer; nightDate is the night it is now, for a date typed into the form.
  isPast: boolean;
  nightDate: string;
  // When rendered inside the per-show tabbed workspace the surrounding layout
  // already supplies the title / back link / tab nav, so the form's own header
  // is suppressed to avoid duplicating them.
  embedded?: boolean;
  // The show's open to-dos (issue key → label, lib/show-health openTodos), so
  // each field that fixes one gets a mark. A mark clears as soon as the field
  // is filled in, before saving.
  todos?: Record<string, string>;
}) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(() => initFormState(initialValues, isPast));
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scheduleTimes = initialValues?.scheduleTimes;
  // A saved time that the schedule has since changed (schedules saved before
  // times followed them). Saving the form writes the schedule's time.
  const timesOutOfDate =
    (scheduleTimes?.doorsTime && scheduleTimes.doorsTime !== (initialValues?.doorsTime ?? '')) ||
    (scheduleTimes?.showTime && scheduleTimes.showTime !== (initialValues?.showTime ?? ''));
  // What to render: a workspace tab shows only its own parts (the Overview
  // holds the basics, the lineup and tickets); the create form shows everything
  // but the post-show archive.
  const shows = (part: FormPart) => (section ? section === part || (section === 'overview' && part !== 'archive') : part !== 'archive');
  const [photosUploading, setPhotosUploading] = useState(false);
  const [photosUploadProgress, setPhotosUploadProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const photosFileInputRef = useRef<HTMLInputElement>(null);
  // Bulk set-tagging: in select mode a click picks a photo (shift-click picks
  // the run since the last click), then "tag selected" applies one band to all.
  const [photoSelectMode, setPhotoSelectMode] = useState(false);
  const [pickedPhotos, setPickedPhotos] = useState<Set<number>>(() => new Set());
  const photoPickAnchor = useRef<number | null>(null);
  const [twinSceneBands, setTwinSceneBands] = useState<TwinSceneBandOption[]>([]);
  // Which band row (index) opened the full band modal, and the name to prefill
  // it with. `editBandId` set → edit that existing band's Birdhaus profile;
  // absent → create a new band. null when the modal is closed.
  const [addBandModal, setAddBandModal] = useState<{
    index: number;
    name: string;
    editBandId?: number;
  } | null>(null);

  // Square donation-link state — created on demand via the button below, never
  // automatically on save. Seeded from whatever's already synced for this show.
  const [square, setSquare] = useState({
    itemId: initialValues?.squareItemId ?? null,
    imageId: initialValues?.squareImageId ?? null,
    links: initialValues?.squareLinks ?? [],
  });
  const [squareBusy, setSquareBusy] = useState(false);
  const [squareMsg, setSquareMsg] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  // The confirmation email preview: what to render, captured when it opens.
  const [emailPreview, setEmailPreview] = useState<Record<string, string> | null>(null);

  // The series picker's options (with each series' next night number).
  // Fetched with the Overview, which owns the series fields.
  const [seriesOptions, setSeriesOptions] = useState<Array<{ id: number; name: string; nextNumber: number }>>([]);
  useEffect(() => {
    if (section && section !== 'overview') return;
    let cancelled = false;
    fetch('/api/admin/series')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!cancelled && Array.isArray(data)) setSeriesOptions(data);
      })
      .catch(() => {
        // picker lists nothing new; saved rows show as "Current series"
      });
    return () => {
      cancelled = true;
    };
  }, [section]);

  // One fetch per form load, cached for the session — every band typeahead
  // row below filters this same list client-side rather than each fetching
  // its own copy. Best-effort: if Twin Scene is unreachable, the local-only
  // typeahead in BandNameInput still works on its own.
  useEffect(() => {
    if (section && section !== 'overview') return;
    let cancelled = false;
    fetch('/api/admin/bands/twinscene')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!cancelled && Array.isArray(data)) setTwinSceneBands(data);
      })
      .catch(() => {
        // degrade to local-only typeahead
      });
    return () => {
      cancelled = true;
    };
  }, [section]);

  // Keep the title following the lineup until the operator writes their own.
  const autoTitle = lineupTitle(form.bands.map(billedName));
  useEffect(() => {
    if (form.titleTouched) return;
    setForm((prev) => (prev.title === autoTitle ? prev : { ...prev, title: autoTitle }));
  }, [autoTitle, form.titleTouched]);
  const [editingSlug, setEditingSlug] = useState(false);

  // Keep the slug derived from date+title until the operator edits it directly.
  useEffect(() => {
    if (form.slugTouched) return;
    setForm((prev) => ({ ...prev, slug: slugify(`${prev.date}-${prev.title}`) }));
  }, [form.date, form.title, form.slugTouched]);

  // A date blocked on the master Calendar (all day, everything or shows only)
  // gets a warning, and saving onto it asks first. Only when the date is new
  // to this show: an existing show already on a blocked day isn't nagged.
  const [blockedNotes, setBlockedNotes] = useState<string[] | null>(null);
  useEffect(() => {
    setBlockedNotes(null);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || form.date === initialValues?.date) return;
    let live = true;
    fetch(`/api/admin/rehearsal/blackouts?date=${form.date}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (live && d?.blocked) setBlockedNotes(d.notes ?? []);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [form.date, initialValues?.date]);
  const blockedText = blockedNotes
    ? `This date is blocked on the calendar${blockedNotes.length ? `: ${blockedNotes.join(' · ')}` : ''}.`
    : null;

  // A show is "past" once its night is over (5am Central the morning after).
  // Post-show edits hide the pre-show "bands available this date" helper.
  const isPastShow = /^\d{4}-\d{2}-\d{2}$/.test(form.date) && form.date < nightDate;

  const hasBands = form.bands.some((b) => b.name.trim());

  // "Need N more" on the Bands header while the bill is short (live as bands
  // are added; only while that to-do is open, so a dismissed one stays quiet).
  const bandsShort = form.targetBandCount - form.bands.filter((b) => b.name.trim()).length;
  const bandsTodo =
    todos.bands && bandsShort > 0 ? `Need ${bandsShort} more band${bandsShort === 1 ? '' : 's'}` : null;

  // Once saved as announced, or once it's happened, the date is frozen with
  // the show's /shows/ id: a show that moves is cancelled and created again on
  // the new date. Judged on what's saved, not the unsaved checkbox, so a draft
  // can still be re-dated and announced in one save.
  const dateFrozen = mode === 'edit' && (Boolean(initialValues?.announced) || isPast);
  // Cancel (or restore) at once, like Delete: a cancelled show keeps its page
  // with a notice and stops selling tickets. Sends only the status.
  const [statusBusy, setStatusBusy] = useState(false);
  async function handleStatusChange(next: 'scheduled' | 'cancelled') {
    if (!initialValues?.id) return;
    const question =
      next === 'cancelled'
        ? 'Cancel this show? Its page stays up with a "Cancelled" notice and ticket sales stop. ' +
          'RSVPs aren\'t emailed and Square tickets aren\'t refunded: do those yourself.'
        : 'Restore this show? Its page goes back to normal and tickets go back on sale.';
    if (!confirm(question)) return;
    setStatusBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/shows/${initialValues.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Failed to update the show');
      set('status', next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update the show');
    } finally {
      setStatusBusy(false);
    }
  }

  function set<K extends keyof FormState>(field: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  function updateBand(
    index: number,
    field: 'name' | 'instagram' | 'bio' | 'photo' | 'notes' | 'billedAs' | 'email' | 'payout',
    value: string
  ) {
    setForm((prev) => {
      const bands = [...prev.bands];
      // Retyping the name severs any link to a matched band profile — either
      // reselect from the dropdown or it becomes a new band on save. A new band
      // has no saved contact, so whatever's in the contact fields gets saved.
      const clearsLink = field === 'name' ? { bandId: null, savedEmail: '', savedPayout: '' } : {};
      bands[index] = { ...bands[index], [field]: value, ...clearsLink };
      return { ...prev, bands };
    });
  }
  function selectBand(index: number, match: BandMatch) {
    setForm((prev) => {
      const bands = [...prev.bands];
      // Picking a band from the dropdown links to that profile, so pull its
      // instagram/bio/photo in wholesale — replacing whatever was there (a
      // previously-linked band's data or leftover typing), which is the point
      // of reselecting. Editing a field afterward still overrides it locally.
      bands[index] = {
        bandId: match.id,
        name: match.name,
        instagram: match.instagram ?? '',
        bio: match.bio ?? '',
        photo: match.photo ?? '',
        // A set note is about this night's set, not the band — keep it.
        notes: bands[index]?.notes ?? '',
        // A billing ("X (Band)") is about the band it was written for.
        billedAs: '',
        // The picked band's saved contact loads after the lineup saves; a
        // contact typed before then is saved to its profile.
        ...EMPTY_CONTACT,
      };
      return { ...prev, bands };
    });
  }
  function addBand() {
    setForm((prev) => ({ ...prev, bands: [...prev.bands, emptyBand()] }));
  }
  // Bill size grows the empty slots, and shrinking it drops trailing empty
  // slots only, never a booked band.
  function setBillSize(n: number) {
    setForm((prev) => {
      let bands = padSlots(prev.bands, n);
      while (bands.length > n && !bands[bands.length - 1].name.trim()) bands = bands.slice(0, -1);
      return { ...prev, targetBandCount: n, bands };
    });
  }
  function moveBand(from: number, to: number) {
    setForm((prev) => {
      const newIndexOf = reorderMap(prev.bands.length, from, to);
      const bands = [...prev.bands];
      const [moved] = bands.splice(from, 1);
      bands.splice(to, 0, moved);
      return {
        ...prev,
        bands,
        // Video and photo set tags are lineup positions: move them with their band.
        videos: prev.videos.map((v) => ({ ...v, bandIndexes: v.bandIndexes.map((i) => newIndexOf[i] ?? i) })),
        photos: prev.photos.map((p) =>
          p.bandIndex === undefined ? p : { ...p, bandIndex: newIndexOf[p.bandIndex] ?? p.bandIndex }
        ),
      };
    });
  }
  function removeBand(index: number) {
    setForm((prev) => ({
      ...prev,
      // The removed band's slot stays open while the bill is still short.
      bands: padSlots(prev.bands.filter((_, i) => i !== index), prev.targetBandCount),
      // Video band tags are lineup positions: drop the removed band and shift
      // later ones down with the lineup, so each video stays on its own band.
      videos: prev.videos.map((v) => ({
        ...v,
        bandIndexes: v.bandIndexes.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i)),
      })),
      // Photo set tags are lineup positions: a photo from the removed band goes
      // back to night-level, and tags past it shift down with the lineup.
      photos: prev.photos.map((p) => {
        if (p.bandIndex === undefined || p.bandIndex < index) return p;
        if (p.bandIndex === index) return { url: p.url, photographerId: p.photographerId };
        return { ...p, bandIndex: p.bandIndex - 1 };
      }),
    }));
  }

  function updateVideo(index: number, field: 'youtube' | 'title', value: string) {
    setForm((prev) => {
      const videos = [...prev.videos];
      videos[index] = { ...videos[index], [field]: value };
      return { ...prev, videos };
    });
  }
  function toggleVideoBand(index: number, bandIndex: number) {
    setForm((prev) => {
      const videos = [...prev.videos];
      const current = videos[index].bandIndexes;
      const bandIndexes = current.includes(bandIndex)
        ? current.filter((i) => i !== bandIndex)
        : [...current, bandIndex];
      videos[index] = { ...videos[index], bandIndexes };
      return { ...prev, videos };
    });
  }
  function addVideo() {
    setForm((prev) => ({
      ...prev,
      videos: [...prev.videos, { youtube: '', title: '', bandIndexes: [] }],
    }));
  }
  function removeVideo(index: number) {
    setForm((prev) => ({ ...prev, videos: prev.videos.filter((_, i) => i !== index) }));
  }

  // Tags the given photos to one set (a position in form.bands), or back to
  // night-level when bandIndex is undefined.
  function tagPhotos(indexes: Iterable<number>, bandIndex: number | undefined) {
    const targets = new Set(indexes);
    setForm((prev) => ({
      ...prev,
      photos: prev.photos.map((p, i) => {
        if (!targets.has(i)) return p;
        return bandIndex === undefined
          ? { url: p.url, photographerId: p.photographerId }
          : { ...p, bandIndex };
      }),
    }));
  }
  function pickPhoto(index: number, extendRange: boolean) {
    setPickedPhotos((prev) => {
      const next = new Set(prev);
      const anchor = photoPickAnchor.current;
      if (extendRange && anchor !== null) {
        const [lo, hi] = anchor < index ? [anchor, index] : [index, anchor];
        for (let i = lo; i <= hi; i++) next.add(i);
      } else if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
    photoPickAnchor.current = index;
  }
  function clearPhotoPicks() {
    setPickedPhotos(new Set());
    photoPickAnchor.current = null;
  }

  // Uploads one or more files and appends them to the gallery, each credited to
  // the currently-selected photographer (form.activePhotographer). Uploads
  // sequentially (not Promise.all) so photosUploadProgress advances one at a
  // time instead of jumping at the end.
  async function handlePhotosUpload(files: FileList | File[]) {
    setError(null);
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    for (const file of fileArray) {
      if (!file.type.startsWith('image/')) {
        setError('Please choose image files only.');
        return;
      }
    }

    setPhotosUploading(true);
    setPhotosUploadProgress({ done: 0, total: fileArray.length });
    try {
      const uploadedUrls: string[] = [];
      for (const file of fileArray) {
        // Shrink big originals in the browser first; gallery photos open in a
        // full-screen lightbox, so keep generous headroom. Server still does
        // the final resize.
        const prepared = await downscaleImage(file, { maxDim: 2400 });
        const formData = new FormData();
        formData.append('file', prepared);
        formData.append('folder', 'photos');
        const res = await fetch('/api/admin/uploads', { method: 'POST', body: formData });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error || `Upload failed for "${file.name}"`);
        uploadedUrls.push(body.url);
        setPhotosUploadProgress((prev) => (prev ? { ...prev, done: prev.done + 1 } : prev));
      }
      setForm((prev) => ({
        ...prev,
        photos: [
          ...prev.photos,
          ...uploadedUrls.map((url) => ({ url, photographerId: prev.activePhotographer.id })),
        ],
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setPhotosUploading(false);
      setPhotosUploadProgress(null);
    }
  }

  // After the lineup saves: write any changed band email / payout handle to
  // that band's profile. The show save resolved every band (including new
  // ones) to an id, in the order sent, so match by position.
  async function saveBandContacts(sent: Band[], resolved: unknown) {
    const resolvedBands = Array.isArray(resolved) ? (resolved as Array<{ bandId?: number | string }>) : [];
    const failures: string[] = [];
    for (const [i, b] of sent.entries()) {
      const bandId = Number(resolvedBands[i]?.bandId ?? b.bandId);
      if (!Number.isInteger(bandId) || bandId <= 0) continue;
      const patch: { contactEmail?: string; paymentMethod?: string } = {};
      const email = joinBandEmails(splitBandEmails(b.email));
      if (email !== b.savedEmail) patch.contactEmail = email;
      if (b.payout.trim() !== b.savedPayout) patch.paymentMethod = b.payout.trim();
      if (Object.keys(patch).length === 0) continue;
      const res = await fetch(`/api/admin/bands/${bandId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => null);
      if (!res?.ok) failures.push(b.name);
    }
    if (failures.length > 0) {
      throw new Error(`Lineup saved, but contact details didn't save for: ${failures.join(', ')}`);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const ownsBasics = !section || section === 'overview';
    if (ownsBasics && !form.title.trim()) {
      setError(form.titleTouched ? 'Title is required' : 'Add a band to the lineup or write a title');
      return;
    }
    if (ownsBasics && !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) {
      setError('Date is required');
      return;
    }
    if (ownsBasics && blockedText && !confirm(`${blockedText} Book the show anyway?`)) return;

    // Bands with an empty name get dropped from the submitted array, which
    // shifts positions — so a video's bandIndexes (recorded against form.bands'
    // original positions) need remapping to where those bands actually land
    // in the filtered array the server will resolve against.
    const nonEmptyBands = form.bands
      .map((b, originalIndex) => ({ b, originalIndex }))
      .filter(({ b }) => b.name.trim());
    const filteredIndexByOriginal = new Map(
      nonEmptyBands.map(({ originalIndex }, filteredIndex) => [originalIndex, filteredIndex])
    );
    // Photo, bio and Instagram aren't sent: they're profile fields, edited in
    // the band profile modal, so a show save never overwrites them with what
    // this form loaded.
    const bandsPayload = nonEmptyBands.map(({ b }) => ({
      name: b.name.trim(),
      ...(b.bandId ? { bandId: b.bandId } : {}),
      // Always sent, so clearing it persists ('' = billed as its name).
      billedAs: b.billedAs.trim(),
    }));

    const fullPayload: Record<string, unknown> = {
      title: form.title.trim(),
      titleInLists: form.titleInLists,
      slug: slugify(form.slug) || undefined,
      date: form.date,
      // Send these nullable text fields even when blank (empty string, not
      // undefined) so clearing one on edit actually persists — JSON.stringify
      // drops undefined keys, and the update route skips absent keys, so an
      // omitted field silently keeps its old value. Both routes normalize
      // ''/blank to null.
      doorsTime: form.doorsTime.trim(),
      showTime: form.showTime.trim(),
      flyer: form.flyer.trim(),
      bands: bandsPayload,
      description: form.description.trim(),
      // Per-photo photographer credit lives on each `photos` entry now (see
      // below). The legacy show-level `photographer` field is intentionally not
      // sent: on create it defaults to null, and on edit an omitted key leaves
      // any existing legacy credit untouched (the public page prefers per-photo
      // credits over it anyway).
      // Only the chosen ticket mode's link is saved; the other is cleared, so
      // the show page never has two to choose between.
      ticketUrl: form.ticketMode === 'square' || form.ticketMode === 'legacy' ? form.ticketUrl.trim() : '',
      externalTicketUrl: form.ticketMode === 'external' ? form.externalTicketUrl.trim() : '',
      // '' clears the cap (null = unlimited); otherwise the parsed integer.
      ticketLimit: form.ticketLimit.trim() === '' ? null : Number(form.ticketLimit.trim()),
      // The RSVP form follows the ticket choice: off only for a promoter's
      // show, whose page shows their ticket link instead.
      rsvpForm: form.ticketMode !== 'external',
      confirmationNote: form.confirmationNote.trim(),
      // '' = back to the standard email.
      rsvpEmailSubject: form.rsvpEmailSubject.trim(),
      rsvpEmailBody: (form.rsvpEmailBody ?? '').trim(),
      donationEmailSubject: form.donationEmailSubject.trim(),
      donationEmailBody: (form.donationEmailBody ?? '').trim(),
      videos: form.videos
        // Title is optional — keep any row that has a YouTube URL so a
        // blank title no longer silently drops the video on save.
        .filter((v) => v.youtube.trim())
        .map((v) => {
          // Remap each selected band from its original lineup position to where
          // it lands in the filtered (non-empty) bands array the server resolves.
          const bandIndexes = v.bandIndexes
            .map((i) => filteredIndexByOriginal.get(i))
            .filter((i): i is number => i !== undefined);
          return {
            youtube: v.youtube.trim(),
            title: v.title.trim(),
            ...(bandIndexes.length > 0 ? { bandIndexes } : {}),
          };
        }),
      photos: form.photos
        .map((p) => {
          // Remap the set tag the same way as videos' bandIndexes above.
          const bandIndex = p.bandIndex === undefined ? undefined : filteredIndexByOriginal.get(p.bandIndex);
          return {
            url: p.url.trim(),
            photographerId: p.photographerId,
            ...(bandIndex !== undefined ? { bandIndex } : {}),
          };
        })
        .filter((p) => p.url),
      announced: form.announced,
      targetBandCount: form.targetBandCount,
      advanceSent: form.advanceSent,
      needsSoundEngineer: form.needsSoundEngineer,
      series: form.series
        .filter((m) => m.seriesId)
        .map((m) => ({
          seriesId: Number(m.seriesId),
          nightNumber: m.nightNumber.trim() ? Number(m.nightNumber.trim()) : null,
        })),
      // Cancel / un-cancel on edit. 'postponed' only comes from Postpone.
      ...(mode === 'edit' && form.status !== 'postponed' ? { status: form.status } : {}),
    };

    // A workspace tab sends only the fields it owns. The Archive tab
    // doesn't send the lineup, so the server can't resolve set tags by lineup
    // position — tag videos/photos by the bands' saved ids instead (every band
    // on that tab is saved, so each has one).
    let payload: Record<string, unknown> = fullPayload;
    if (section) {
      payload = Object.fromEntries(
        Object.entries(fullPayload).filter(([k]) => SECTION_FIELDS[section].includes(k))
      );
      if (section === 'archive') {
        const idAt = (i: number) => form.bands[i]?.bandId ?? null;
        payload.videos = form.videos
          .filter((v) => v.youtube.trim())
          .map((v) => {
            const bandIds = [...new Set(v.bandIndexes.map(idAt).filter((id): id is number => id != null))];
            return {
              youtube: v.youtube.trim(),
              title: v.title.trim(),
              ...(bandIds.length > 0 ? { bandIds } : {}),
            };
          });
        payload.photos = form.photos
          .map((p) => {
            const bandId = p.bandIndex === undefined ? null : idAt(p.bandIndex);
            return {
              url: p.url.trim(),
              photographerId: p.photographerId,
              ...(bandId != null ? { bandId } : {}),
            };
          })
          .filter((p) => p.url);
      }
    }

    setSubmitting(true);
    try {
      const url = mode === 'create' ? '/api/admin/shows' : `/api/admin/shows/${initialValues?.id}`;
      const method = mode === 'create' ? 'POST' : 'PATCH';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Failed to save show');
      if (section === 'overview') await saveBandContacts(nonEmptyBands.map(({ b }) => b), body?.bands);
      // Editing inside the per-show workspace: stay put and refresh so the tab
      // badges and other tabs pick up the change — no more bouncing to the shows
      // list mid-edit. Creating a show (or the standalone form) still navigates.
      if (mode === 'edit' && embedded) {
        router.refresh();
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      } else {
        router.push('/admin/shows');
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save show');
    } finally {
      setSubmitting(false);
    }
  }

  async function copyShareLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  }

  async function handleDelete() {
    if (!initialValues?.id) return;
    if (!confirm('Delete this show? This can\'t be undone.')) return;
    try {
      const res = await fetch(`/api/admin/shows/${initialValues.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      router.push('/admin/shows');
      router.refresh();
    } catch {
      setError('Failed to delete show — try again.');
    }
  }

  async function handleSquareSync() {
    if (!initialValues?.id) return;
    setSquareBusy(true);
    setSquareMsg(null);
    try {
      const res = await fetch(`/api/admin/shows/${initialValues.id}/square`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Square sync failed');
      setSquare({
        itemId: data.itemId ?? square.itemId,
        imageId: data.imageId ?? square.imageId,
        links: Array.isArray(data.links) ? data.links : square.links,
      });
      // The route has already pointed shows.ticket_url at our tickets page;
      // mirror it into the form so a later Save keeps it.
      if (typeof data.ticketUrl === 'string') set('ticketUrl', data.ticketUrl);
      const byStatus: Record<string, string> = {
        disabled: 'Square only runs on the live site, so tickets can’t be set up here.',
        created: 'Tickets are set up and live on the show page.',
        flyer_attached: 'Flyer added to the Square listing.',
        no_flyer: 'Tickets are on. Add a flyer on the Overview tab, then attach it here.',
        exists: 'Tickets are on.',
      };
      setSquareMsg(byStatus[data.status] ?? null);
    } catch (err) {
      setSquareMsg(err instanceof Error ? err.message : 'Square sync failed');
    } finally {
      setSquareBusy(false);
    }
  }

  // Combined Videos / Photos card. Rendered in one of two spots depending on
  // whether the show is in the past: for past shows it moves up directly under
  // Show details and opens by default (the gallery is the main post-show task);
  // for upcoming shows it stays lower down and collapsed. Defined as a helper so
  // the markup lives in exactly one place regardless of position.
  const videosPhotosSection = (defaultOpen: boolean) => (
    <Section
      title="Videos / Photos"
      collapsible
      defaultOpen={defaultOpen}
      action={
        <button type="button" onClick={addVideo} className="text-data-caption-13 border border-surface-ink px-2 py-1 cursor-pointer hover:bg-surface-paper-shade">
          + add video
        </button>
      }
    >
      <div className="space-y-5">
        <div className="space-y-2">
          {form.videos.map((video, index) => (
            <div key={index} className="border border-surface-ink p-3 space-y-2">
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-start">
                <input
                  placeholder="YouTube URL or video ID"
                  value={video.youtube}
                  onChange={(e) => updateVideo(index, 'youtube', e.target.value)}
                  onBlur={(e) => updateVideo(index, 'youtube', extractYoutubeId(e.target.value))}
                  className={`${inputClass} w-full`}
                />
                <input
                  placeholder="Title"
                  value={video.title}
                  onChange={(e) => updateVideo(index, 'title', e.target.value)}
                  className={`${inputClass} w-full`}
                />
                <button
                  type="button"
                  onClick={() => removeVideo(index)}
                  className="text-accent-red cursor-pointer hover:underline text-body-3 px-2"
                >
                  Remove
                </button>
              </div>
              {hasBands && (
                <div>
                  <p className="text-data-caption-13 text-surface-ink/60 mb-1.5">
                    Which band(s) is this a video of? (optional)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {form.bands.map((band, bandIdx) => {
                      if (!band.name.trim()) return null;
                      const selected = video.bandIndexes.includes(bandIdx);
                      return (
                        <button
                          key={bandIdx}
                          type="button"
                          onClick={() => toggleVideoBand(index, bandIdx)}
                          className={
                            selected
                              ? 'text-data-caption-13  px-2.5 py-1 border border-surface-ink bg-surface-ink text-surface-paper'
                              : 'text-data-caption-13  px-2.5 py-1 border border-surface-ink text-surface-ink/80 hover:border-accent-red'
                          }
                        >
                          {band.name || `Band ${bandIdx + 1}`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ))}
          {form.videos.length === 0 && <p className="text-data-caption-13 text-surface-ink/60">No videos added yet.</p>}
        </div>

        <div className="pt-4 border-t border-surface-ink space-y-3">
          <div>
            <label className={FORM.label}>
              Photographer for these photos
            </label>
            <PhotographerNameInput
              value={form.activePhotographer.name}
              onChange={(value) =>
                setForm((prev) => ({ ...prev, activePhotographer: { id: null, name: value } }))
              }
              onSelect={(match: PhotographerMatch) =>
                setForm((prev) => ({
                  ...prev,
                  activePhotographer: { id: match.id, name: match.name },
                  photographerNames: { ...prev.photographerNames, [match.id]: match.name },
                }))
              }
              placeholder="Choose or add a photographer…"
              className={`${inputClass} w-full sm:max-w-sm`}
            />
            <p className="mt-1 text-data-caption-13 text-surface-ink/60 max-w-prose">
              Photos you upload are credited to this photographer (pulled from the Photographers
              registry). Shooting a gallery with more than one? Upload each person&apos;s batch
              under their name — or switch the name here and click a photo below to re-credit it.
            </p>
          </div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-data-overline-11 font-bold leading-[1.3] tracking-[--spacing(0.625)] uppercase">
              Photos
            </label>
            <button
              type="button"
              onClick={() => photosFileInputRef.current?.click()}
              disabled={photosUploading}
              className="text-data-caption-13 border border-surface-ink px-2 py-1 cursor-pointer hover:bg-surface-paper-shade disabled:opacity-50"
            >
              {photosUploadProgress
                ? `Uploading ${photosUploadProgress.done}/${photosUploadProgress.total}...`
                : '+ Upload photos'}
            </button>
            <input
              ref={photosFileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = e.target.files;
                if (files && files.length > 0) handlePhotosUpload(files);
                e.target.value = '';
              }}
            />
          </div>
          {form.photos.length > 0 && hasBands && (
            <div className="space-y-2 border border-surface-ink px-3 py-2 text-data-caption-13">
              {photoSelectMode ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-surface-ink/80 tabular-nums">{pickedPhotos.size} selected</span>
                    <button
                      type="button"
                      onClick={() => setPickedPhotos(new Set(form.photos.map((_, i) => i)))}
                      className="text-surface-ink/60 underline underline-offset-2 hover:text-accent-red"
                    >
                      all
                    </button>
                    <button
                      type="button"
                      onClick={clearPhotoPicks}
                      className="text-surface-ink/60 underline underline-offset-2 hover:text-accent-red"
                    >
                      none
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoSelectMode(false);
                        clearPhotoPicks();
                      }}
                      className="ml-auto border border-surface-ink px-2 py-1 cursor-pointer hover:bg-surface-paper-shade"
                    >
                      Done
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-surface-ink/60">Tag selected →</span>
                    {form.bands.map((band, bandIdx) => !band.name.trim() ? null : (
                      <button
                        key={bandIdx}
                        type="button"
                        disabled={pickedPhotos.size === 0}
                        onClick={() => {
                          tagPhotos(pickedPhotos, bandIdx);
                          clearPhotoPicks();
                        }}
                        className=" px-2.5 py-1 border border-surface-ink text-surface-ink/80 hover:border-accent-red disabled:opacity-40"
                      >
                        {band.name || `Band ${bandIdx + 1}`}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={pickedPhotos.size === 0}
                      onClick={() => {
                        tagPhotos(pickedPhotos, undefined);
                        clearPhotoPicks();
                      }}
                      className=" px-2.5 py-1 border border-dashed border-surface-ink text-surface-ink/60 hover:border-accent-red disabled:opacity-40"
                    >
                      Whole night
                    </button>
                  </div>
                  <p className="text-surface-ink/60">Click photos to select; shift-click selects everything in between.</p>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-surface-ink/60">
                    {[
                      `Whole night ${form.photos.filter((p) => p.bandIndex === undefined).length}`,
                      ...form.bands.flatMap((band, bandIdx) =>
                        band.name.trim()
                          ? [`${band.name} ${form.photos.filter((p) => p.bandIndex === bandIdx).length}`]
                          : []
                      ),
                    ].join(' · ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPhotoSelectMode(true)}
                    className="ml-auto border border-surface-ink px-2 py-1 cursor-pointer hover:bg-surface-paper-shade"
                  >
                    Tag photos by set
                  </button>
                </div>
              )}
            </div>
          )}
          {form.photos.length === 0 ? (
            <p className="text-data-caption-13 text-surface-ink/60">
              No photos yet — choose a photographer above, then use “Upload photos”.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {form.photos.map((photo, i) => {
                const creditName =
                  photo.photographerId != null ? form.photographerNames[photo.photographerId] : null;
                const picked = photoSelectMode && pickedPhotos.has(i);
                return (
                  <div
                    key={`${photo.url}-${i}`}
                    className={`group relative overflow-hidden  border ${
                      picked ? 'border-surface-ink ring-2 ring-accent-red' : 'border-surface-ink/20'
                    }`}
                  >
                    <div className="relative aspect-square">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                      {photoSelectMode ? (
                        <button
                          type="button"
                          onClick={(e) => pickPhoto(i, e.shiftKey)}
                          aria-label={picked ? 'Deselect photo' : 'Select photo'}
                          aria-pressed={picked}
                          className="absolute inset-0 flex items-start justify-start p-1.5 select-none"
                        >
                          <span
                            className={`flex h-5 w-5 items-center justify-center  border text-data-caption-13 ${
                              picked
                                ? 'border-surface-ink bg-surface-ink text-surface-paper'
                                : 'border-surface-ink bg-surface-paper/60'
                            }`}
                          >
                            {picked ? '✓' : ''}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            // Picks are indexes, so a removal would shift them.
                            clearPhotoPicks();
                            setForm((prev) => ({
                              ...prev,
                              photos: prev.photos.filter((_, j) => j !== i),
                            }));
                          }}
                          aria-label="Remove photo"
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center  bg-surface-paper/80 text-surface-ink opacity-0 transition-opacity hover:bg-surface-paper-shade group-hover:opacity-100"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => {
                          const photos = [...prev.photos];
                          photos[i] = { ...photos[i], photographerId: prev.activePhotographer.id };
                          return { ...prev, photos };
                        })
                      }
                      title="Credit this photo to the photographer selected above"
                      className="block w-full truncate px-2 py-1 text-left text-data-label-10-small hover:bg-surface-paper-shade"
                    >
                      {creditName ? (
                        <span className="text-surface-ink/80">📷 {creditName}</span>
                      ) : (
                        <span className="text-surface-ink/60">Uncredited — click to credit</span>
                      )}
                    </button>
                    {hasBands && (
                      <select
                        aria-label="Set this photo is from"
                        value={photo.bandIndex ?? ''}
                        onChange={(e) =>
                          tagPhotos([i], e.target.value === '' ? undefined : Number(e.target.value))
                        }
                        className={`block w-full truncate bg-transparent px-1.5 pb-1 text-data-label-10-small focus:outline-none ${
                          photo.bandIndex === undefined ? 'text-surface-ink/60' : 'text-surface-ink/80'
                        }`}
                      >
                        <option value="" className="bg-surface-paper">
                          Whole night
                        </option>
                        {form.bands.map((band, bandIdx) => !band.name.trim() ? null : (
                          <option key={bandIdx} value={bandIdx} className="bg-surface-paper">
                            {band.name || `Band ${bandIdx + 1}`}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Section>
  );

  return (
    <>
    {addBandModal && (
      <AddBandModal
        initialName={addBandModal.name}
        editBandId={addBandModal.editBandId}
        onCreated={(match) => {
          selectBand(addBandModal.index, match);
          setAddBandModal(null);
        }}
        onClose={() => setAddBandModal(null)}
      />
    )}
    {emailPreview && (
      <EmailPreviewModal
        request={emailPreview}
        showDonation={form.ticketMode === 'square'}
        onClose={() => setEmailPreview(null)}
      />
    )}
    <form onSubmit={handleSubmit} className="space-y-6">
      {!embedded && (
        <PageHeader
          overline="Shows"
          title={mode === 'create' ? 'New show' : 'Edit show'}
          actions={
          <div className="flex items-center gap-4">
            {mode === 'edit' && initialValues?.id && (
              <Link
                href={`/admin/shows/${initialValues.id}/settlement`}
                className={`text-body-3 ${ADMIN_TYPE.link}`}
              >
                Settlement →
              </Link>
            )}
            <button
              type="button"
              onClick={() => router.push('/admin/shows')}
              className={`text-body-3 ${ADMIN_TYPE.link}`}
            >
              ← Back to shows
            </button>
          </div>
          }
        />
      )}

      {error && (
        <div role="alert" className={`${FORM.error} flex items-center justify-between gap-3`}>
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className={ADMIN_TYPE.link}>
            Dismiss
          </button>
        </div>
      )}

      {mode !== 'edit' && (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <span />

        {/* Announced = listed on the public site. Here only when creating a
            show (a field that saves with it); an existing show's Announce is
            the button in the workspace header. */}
        <div className="flex flex-wrap items-center gap-3">
          <StatusMark tone={form.announced ? 'ok' : 'neutral'}>
            {form.announced ? 'Announced · public' : 'Draft · hidden'}
          </StatusMark>
          <button
            type="button"
            onClick={() => set('announced', !form.announced)}
            aria-pressed={form.announced}
            className={buttonClassName(form.announced ? 'ghost' : 'secondary', 's')}
          >
            {form.announced ? 'Unannounce' : 'Announce'}
          </button>
        </div>
      </div>
      )}

      {shows('lineup') && (
      <>
      <Section
        title={`Lineup · ${form.bands.filter((b) => b.name.trim()).length} of ${form.targetBandCount}`}
        id="bands"
        todo={bandsTodo}
        action={
          <div className="flex flex-wrap items-center justify-end gap-3">
            {section === 'overview' && (
              // Advancing happens by email outside the app; tick this once it's
              // sent (saves with the form). Clears the "Not advanced yet" to-do.
              <label id="advance-sent" className="flex scroll-mt-6 cursor-pointer items-center gap-2 text-body-3">
                <input
                  type="checkbox"
                  checked={form.advanceSent}
                  onChange={(e) => set('advanceSent', e.target.checked)}
                  className="h-4 w-4 accent-surface-ink"
                />
                Advance sent
                {todos.advance && !form.advanceSent && (
                  <span aria-label="To do" className="h-1.5 w-1.5 bg-spectrum-amber" />
                )}
              </label>
            )}
            <label className="flex items-center gap-2 text-data-caption-13 text-surface-ink/60">
              Bill size
              <input
                type="number"
                min={1}
                value={form.targetBandCount}
                onChange={(e) => setBillSize(Math.max(1, Number(e.target.value) || 1))}
                className={`${FIELD_INLINE} w-14 text-center`}
              />
            </label>
            <button type="button" onClick={addBand} className="text-data-caption-13 border border-surface-ink px-2 py-1 cursor-pointer hover:bg-surface-paper-shade">
              + slot
            </button>
          </div>
        }
      >
        <LineupEditor
          bands={form.bands}
          billSize={form.targetBandCount}
          showContacts={section === 'overview'}
          twinSceneBands={twinSceneBands}
          onNameChange={(index, name) => updateBand(index, 'name', name)}
          onSelect={selectBand}
          onAddNew={(index, name) => setAddBandModal({ index, name })}
          onEditProfile={(index) => {
            const band = form.bands[index];
            setAddBandModal({ index, name: band.name, editBandId: band.bandId ?? undefined });
          }}
          onContactChange={(index, field, value) => updateBand(index, field, value)}
          onBilledAsChange={(index, value) => updateBand(index, 'billedAs', value)}
          onRemove={removeBand}
          onMove={moveBand}
        />
        <p className="mt-2 text-data-caption-13 text-surface-ink/60">Headliner first. Drag ⠿ to reorder.</p>
      </Section>
      </>
      )}

      {shows('overview') && (
      <>
      <Section title="Show details">
      {mode === 'edit' && form.status !== 'scheduled' && (
        <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-body-3">
          <StatusMark tone="problem">{form.status === 'cancelled' ? 'Cancelled' : 'Postponed'}</StatusMark>
          {form.status === 'postponed' && initialValues?.rescheduledTo ? (
            <span>
              Moved to{' '}
              <Link href={`/admin/shows/${initialValues.rescheduledTo.id}`} className="underline">
                {initialValues.rescheduledTo.catalogueId} ({initialValues.rescheduledTo.date})
              </Link>
            </span>
          ) : (
            <span className="text-surface-ink/60">
              The show page says so, and ticket sales are closed.
            </span>
          )}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div>
          <label className={FORM.label}>Date*</label>
          <input
            required
            type="date"
            value={form.date}
            onChange={(e) => set('date', e.target.value)}
            disabled={dateFrozen || form.status === 'postponed'}
            className={`${inputClass} w-full min-w-0 appearance-none disabled:opacity-60`}
          />
          {blockedText && (
            <p role="alert" className="mt-1.5 text-data-caption-13 font-bold text-accent-red">
              {blockedText}{' '}
              <Link href={`/admin/calendar?month=${form.date.slice(0, 7)}&day=${form.date}`} className="underline">
                See calendar
              </Link>
            </p>
          )}
          {mode === 'edit' && initialValues?.catalogueId && (
            <p className="mt-1.5 text-data-caption-13 text-surface-ink/60">
              Page:{' '}
              <a href={`/shows/${initialValues.catalogueId}`} target="_blank" rel="noopener noreferrer" className="underline">
                /shows/{initialValues.catalogueId}
              </a>
            </p>
          )}
          {dateFrozen && (
            <p className="mt-1 text-data-caption-13 text-surface-ink/60">
              {initialValues?.announced ? 'Announced' : 'Past'}: the date is locked to this night&apos;s page.
              {!isPastShow && form.status === 'scheduled' &&
                ' If the show moves, cancel it (at the bottom) and create the new date.'}
            </p>
          )}
        </div>
        <div className="flex gap-3">
          <div className="flex-1">
            <label className={FORM.label}>Doors time</label>
            <input
              placeholder="7:00pm"
              value={form.doorsTime}
              onChange={(e) => set('doorsTime', e.target.value)}
              onBlur={(e) => set('doorsTime', formatShowTime(e.target.value))}
              readOnly={Boolean(scheduleTimes?.doorsTime)}
              className={`${inputClass} w-full read-only:opacity-60`}
            />
          </div>
          <div className="flex-1">
            <label className={FORM.label}>Show time</label>
            <input
              placeholder="7:30pm"
              value={form.showTime}
              onChange={(e) => set('showTime', e.target.value)}
              onBlur={(e) => set('showTime', formatShowTime(e.target.value))}
              readOnly={Boolean(scheduleTimes?.showTime)}
              className={`${inputClass} w-full read-only:opacity-60`}
            />
          </div>
        </div>
        {(scheduleTimes?.doorsTime || scheduleTimes?.showTime) && initialValues?.id && (
          <p className="col-span-full -mt-1 text-data-caption-13 text-surface-ink/60">
            {scheduleTimes.doorsTime && scheduleTimes.showTime ? 'These come' : 'The locked time comes'} from the{' '}
            <a
              href="#schedule"
              className="underline decoration-dotted underline-offset-2 hover:text-accent-red"
            >
              schedule below
            </a>{' '}
            — change them there and the public page, Portal and TV follow.
            {timesOutOfDate && ' The public page still shows the old times: Save changes to update it.'}
          </p>
        )}
        <div className="col-span-full space-y-2 border-t border-surface-ink/20 pt-3">
          {form.titleTouched || !autoTitle ? (
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <label htmlFor="show-title" className={FORM.label}>Title*</label>
                {autoTitle && form.title !== autoTitle && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, titleTouched: false }))}
                    className="text-data-caption-13 text-surface-ink/70 underline underline-offset-2 hover:text-accent-red"
                  >
                    Use the lineup: {autoTitle}
                  </button>
                )}
              </div>
              <input
                id="show-title"
                required
                placeholder={autoTitle ? undefined : 'Fills in from the lineup, or write one'}
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value, titleTouched: true }))}
                className={`${inputClass} w-full`}
              />
              {/* Without a lineup the lists show the title anyway. */}
              {autoTitle && form.title.trim() !== autoTitle && (
                <label className="mt-2 flex items-center gap-2 text-body-3">
                  <input
                    type="checkbox"
                    checked={form.titleInLists}
                    onChange={(e) => set('titleInLists', e.target.checked)}
                  />
                  Show this title in the show list instead of the band names
                </label>
              )}
            </div>
          ) : (
            <p className="text-body-3">
              <span className="text-surface-ink/60">Title </span>
              <span className="font-bold">{form.title}</span>
              <span className="text-surface-ink/60"> (from the lineup) </span>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, titleTouched: true }))}
                className="text-data-caption-13 underline underline-offset-2 hover:text-accent-red"
              >
                edit
              </button>
            </p>
          )}
          {editingSlug ? (
            <div>
              <label htmlFor="show-slug" className={FORM.label}>Slug</label>
              <input
                id="show-slug"
                value={form.slug}
                onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value, slugTouched: true }))}
                className={`${inputClass} w-full`}
              />
            </div>
          ) : (
            <p className="text-data-caption-13 text-surface-ink/60">
              Slug {form.slug || '(from the date and title)'}{' '}
              <button
                type="button"
                onClick={() => setEditingSlug(true)}
                className="underline underline-offset-2 hover:text-accent-red"
              >
                edit
              </button>
            </p>
          )}
        </div>
        <div id="flyer" className="col-span-full scroll-mt-6">
          <ImageUploadField
            label={
              <span className="flex items-center gap-3">
                Flyer
                {todos.flyer && !form.flyer.trim() && <TodoMark>Needed</TodoMark>}
              </span>
            }
            value={form.flyer}
            onChange={(url) => set('flyer', url)}
            folder="flyers"
            previewClassName="mt-2 max-w-xs "
          />
        </div>
        <div className="col-span-full">
          <label htmlFor="show-description" className={FORM.label}>Description</label>
          <textarea
            id="show-description"
            rows={3}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            className={`${inputClass} w-full resize-none`}
          />
        </div>
        <div className="col-span-full">
          <span className={FORM.label}>Series</span>
          {form.series.length > 0 && (
            <div className="flex flex-col gap-2">
              {form.series.map((m, index) => {
                const taken = new Set(form.series.filter((_, j) => j !== index).map((o) => o.seriesId));
                const updateRow = (patch: Partial<{ seriesId: string; nightNumber: string }>) =>
                  setForm((prev) => ({
                    ...prev,
                    series: prev.series.map((row, j) => (j === index ? { ...row, ...patch } : row)),
                  }));
                return (
                  <div key={index} className="flex items-center gap-3">
                    <select
                      aria-label="Series"
                      value={m.seriesId}
                      onChange={(e) => {
                        const id = e.target.value;
                        const option = seriesOptions.find((o) => String(o.id) === id);
                        // Picking a series suggests its next night number.
                        updateRow({ seriesId: id, nightNumber: id ? String(option?.nextNumber ?? '') : '' });
                      }}
                      className={`${inputClass} min-w-0 flex-1`}
                    >
                      <option value="">Pick a series…</option>
                      {m.seriesId && !seriesOptions.some((o) => String(o.id) === m.seriesId) && (
                        <option value={m.seriesId}>Current series</option>
                      )}
                      {seriesOptions
                        .filter((o) => !taken.has(String(o.id)))
                        .map((o) => (
                          <option key={o.id} value={String(o.id)}>{o.name}</option>
                        ))}
                    </select>
                    <label className="flex items-center gap-2 text-data-caption-13">
                      Night #
                      <input
                        type="number"
                        min={1}
                        step={1}
                        aria-label="Night number"
                        value={m.nightNumber}
                        onChange={(e) => updateRow({ nightNumber: e.target.value })}
                        className={`${inputClass} w-20`}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, series: prev.series.filter((_, j) => j !== index) }))}
                      className="text-data-caption-13 text-accent-red underline underline-offset-2"
                    >
                      Remove
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          <p className="mt-1 text-data-caption-13 text-surface-ink/60">
            <button
              type="button"
              onClick={() => setForm((prev) => ({ ...prev, series: [...prev.series, { seriesId: '', nightNumber: '' }] }))}
              className="underline underline-offset-2 hover:text-accent-red"
            >
              + Add to a series
            </button>{' '}
            Groups this show with the other nights of a series (Winter Shindig, Fresh Cuts). A night can be in more
            than one. Lineup and tickets stay this show&apos;s own.{' '}
            <Link href="/admin/series" className="underline underline-offset-2 hover:text-accent-red">Manage series</Link>
          </p>
        </div>
      </div>
      </Section>
      </>
      )}

      {shows('lineup') && !section && (
      <Section title="Sound">
        <div>
          <label className="flex items-center gap-2 text-body-3">
            <input
              type="checkbox"
              checked={form.needsSoundEngineer}
              onChange={(e) => set('needsSoundEngineer', e.target.checked)}
            />
            Needs a sound engineer
          </label>
          <p className="text-data-caption-13 text-surface-ink/60 mt-1 max-w-prose">
            Puts this show in the sound engineer queue and emails whoever books sound when you save.
            Leave it off for nights you&apos;re running sound yourself.
          </p>
        </div>
      </Section>
      )}

      {shows('tickets') && (
      <>
      <Section
        id="tickets"
        title="Tickets"
        todo={todos.tickets && form.ticketMode === 'none' ? 'No advance tickets' : null}
        collapsible
        defaultOpen={Boolean(section) && !isPastShow}
      >
        <fieldset>
          <legend className={FORM.label}>Advance tickets</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {TICKET_MODES.map((m) => {
              const selected = form.ticketMode === m.value;
              return (
                <label
                  key={m.value}
                  className={`flex cursor-pointer items-start gap-2 border p-3 ${
                    selected ? 'border-surface-ink bg-surface-paper-shade' : 'border-surface-ink/30 hover:border-surface-ink'
                  }`}
                >
                  <input
                    type="radio"
                    name="ticket-mode"
                    value={m.value}
                    checked={selected}
                    onChange={() => set('ticketMode', m.value)}
                    className="mt-1"
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-body-3 font-bold">{m.label}</span>
                    <span className="text-data-caption-13 text-surface-ink/60">{m.hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {form.ticketMode === 'legacy' && (
          <div className="mt-4">
            <label className={FORM.label}>Older ticket link</label>
            <input
              value={form.ticketUrl}
              onChange={(e) => set('ticketUrl', e.target.value)}
              className={`${inputClass} w-full`}
            />
            <p className="text-data-caption-13 text-surface-ink/60 mt-1 max-w-prose">
              This show uses a ticket link pasted in by hand (from before the Square setup button). Picking an
              option above replaces it when you save.
            </p>
          </div>
        )}

        {form.ticketMode === 'external' && (
          <div className="mt-4">
            <label className={FORM.label}>Promoter&apos;s ticket link</label>
            <input
              value={form.externalTicketUrl}
              onChange={(e) => set('externalTicketUrl', e.target.value)}
              placeholder="https://"
              className={`${inputClass} w-full`}
            />
          </div>
        )}

        {form.ticketMode === 'square' && (
          <div className="mt-4 space-y-4">
            {mode !== 'edit' || !initialValues?.id ? (
              <p className="text-body-3 text-surface-ink/60">Save the show first, then set up tickets here.</p>
            ) : !square.itemId ? (
              <div className="space-y-3">
                <p className="text-body-3 max-w-prose">
                  Creates the show in Square with $10 / $20 / $30 donation tiers. Tickets go live on the show page as
                  soon as it&apos;s done, with no Save needed.
                </p>
                <ul className="space-y-1">
                  <li>
                    {(initialValues.scheduleTimes?.doorsTime || initialValues.scheduleTimes?.showTime || initialValues.doorsTime?.trim() || initialValues.showTime?.trim()) ? (
                      <StatusMark tone="ok">Doors time</StatusMark>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <StatusMark tone="problem">Doors time</StatusMark>
                        <span className="text-data-caption-13 text-surface-ink/60">
                          Needed. Add Doors to the schedule on the Overview tab.
                        </span>
                      </span>
                    )}
                  </li>
                  <li>
                    {initialValues.flyer?.trim() ? (
                      <StatusMark tone="ok">Flyer</StatusMark>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <StatusMark tone="neutral">Flyer</StatusMark>
                        <span className="text-data-caption-13 text-surface-ink/60">
                          Optional. You can add it to Square later.
                        </span>
                      </span>
                    )}
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={handleSquareSync}
                  disabled={squareBusy || !((initialValues.scheduleTimes?.doorsTime || initialValues.scheduleTimes?.showTime || initialValues.doorsTime?.trim() || initialValues.showTime?.trim()))}
                  className={buttonClassName('primary', 's')}
                >
                  {squareBusy ? 'Setting up…' : 'Set up tickets'}
                </button>
              </div>
            ) : !form.ticketUrl.trim() ? (
              <div className="space-y-3">
                <p className="text-body-3 max-w-prose">
                  Square is already set up for this show, but tickets are turned off.
                </p>
                <button
                  type="button"
                  onClick={handleSquareSync}
                  disabled={squareBusy}
                  className={buttonClassName('primary', 's')}
                >
                  {squareBusy ? 'Turning on…' : 'Turn tickets on'}
                </button>
              </div>
            ) : (
              (() => {
                const shareUrl = initialValues.catalogueId
                  ? `${SITE_URL}/shows/${initialValues.catalogueId}/tickets`
                  : form.ticketUrl;
                const prices = square.links.map((l) => formatDollars(l.amountCents)).join(' / ');
                const sold = initialValues.ticketsSold ?? 0;
                const limit = form.ticketLimit.trim();
                return (
                  <div className="space-y-4">
                    <div>
                      <span className={FORM.label}>Link to share</span>
                      <div className="flex flex-wrap items-center gap-3">
                        <a
                          href={shareUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-body-3 break-all underline underline-offset-4 hover:text-accent-red"
                        >
                          {shareUrl}
                        </a>
                        <button
                          type="button"
                          onClick={() => copyShareLink(shareUrl)}
                          className={buttonClassName('secondary', 's')}
                        >
                          {linkCopied ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <p className="text-data-caption-13 text-surface-ink/60 mt-1 max-w-prose">
                        Post this link or the show page. Every buyer gets a fresh Square checkout from here.
                      </p>
                    </div>

                    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-body-3">
                      <dt className="text-surface-ink/60">Prices</dt>
                      <dd>{prices || '—'}</dd>
                      <dt className="text-surface-ink/60">Sold online</dt>
                      <dd>{limit ? `${sold} of ${limit}` : sold}</dd>
                    </dl>

                    <div>
                      <label className={FORM.label}>Online ticket limit</label>
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        placeholder="No limit"
                        value={form.ticketLimit}
                        onChange={(e) => set('ticketLimit', e.target.value.replace(/[^0-9]/g, ''))}
                        className={`${FIELD_INLINE} w-40`}
                      />
                      <p className="text-data-caption-13 text-surface-ink/60 mt-1 max-w-prose">
                        New shows start at 50. Leave blank for no cap. Counts online sales only, not the door. Once it&apos;s reached, the
                        tickets page says sold out and points people to the door.
                      </p>
                    </div>

                    {!square.imageId && (
                      <div className="flex flex-wrap items-center gap-3">
                        <TodoMark>No flyer on the Square listing</TodoMark>
                        {initialValues.flyer?.trim() ? (
                          <button
                            type="button"
                            onClick={handleSquareSync}
                            disabled={squareBusy}
                            className={buttonClassName('secondary', 's')}
                          >
                            {squareBusy ? 'Attaching…' : 'Attach flyer'}
                          </button>
                        ) : (
                          <span className="text-data-caption-13 text-surface-ink/60">
                            Add one on the Overview tab first.
                          </span>
                        )}
                      </div>
                    )}

                    <p className="text-data-caption-13 text-surface-ink/60 max-w-prose">
                      Square keeps the title, date and time from setup. Changing them here later doesn&apos;t
                      update Square.
                    </p>
                  </div>
                );
              })()
            )}
            {squareMsg && <p className="text-data-caption-13 text-surface-ink/60">{squareMsg}</p>}
          </div>
        )}

        {/* A promoter's show has no RSVP form or donations here, so no emails. */}
        {form.ticketMode !== 'external' && (
          <div className="mt-4">
            <p className={FORM.label}>Confirmation emails</p>
            {/* The note only goes in a standard email, so it's gone once every
                email this show sends has its own text. */}
            {(form.rsvpEmailBody === null || (form.ticketMode === 'square' && form.donationEmailBody === null)) && (
              <div className="mb-4">
                <label htmlFor="show-confirmation-note" className="text-body-3 block mb-1">Add a note</label>
                <textarea
                  id="show-confirmation-note"
                  rows={5}
                  value={form.confirmationNote}
                  onChange={(e) => set('confirmationNote', e.target.value)}
                  className={`${inputClass} w-full`}
                />
                <p className="text-data-caption-13 text-surface-ink/60 mt-1 max-w-prose">
                  Optional. Goes near the top of the standard email, above the address and house info.
                </p>
              </div>
            )}
            {(form.ticketMode === 'square' ? (['rsvp', 'donation'] as const) : (['rsvp'] as const)).map((kind) => {
              const subjectField = kind === 'rsvp' ? 'rsvpEmailSubject' : 'donationEmailSubject';
              const bodyField = kind === 'rsvp' ? 'rsvpEmailBody' : 'donationEmailBody';
              return (
                <ConfirmationEmailEditor
                  key={kind}
                  kind={kind}
                  subject={form[subjectField]}
                  body={form[bodyField]}
                  starter={{
                    note: form.confirmationNote,
                    hasTimes: Boolean(form.doorsTime.trim() && form.showTime.trim()),
                    hasTickets: form.ticketMode !== 'none' && Boolean(form.ticketUrl.trim()),
                  }}
                  onChange={(next) => setForm((prev) => ({ ...prev, [subjectField]: next.subject, [bodyField]: next.body }))}
                />
              );
            })}
            <p className="text-data-caption-13 text-surface-ink/60 max-w-prose">
              Changes only apply to emails sent after you save.
            </p>
            <button
              type="button"
              onClick={() =>
                setEmailPreview({
                  title: form.title,
                  date: form.date,
                  doorsTime: form.doorsTime,
                  showTime: form.showTime,
                  flyer: form.flyer,
                  // As saved (see the payload): no link when tickets are off.
                  ticketUrl: form.ticketMode === 'none' ? '' : form.ticketUrl,
                  showParam: initialValues?.catalogueId ?? form.slug,
                  note: form.confirmationNote,
                  rsvpEmailSubject: form.rsvpEmailSubject,
                  rsvpEmailBody: form.rsvpEmailBody ?? '',
                  donationEmailSubject: form.donationEmailSubject,
                  donationEmailBody: form.donationEmailBody ?? '',
                })
              }
              className={`${buttonClassName('secondary', 's')} mt-3`}
            >
              Preview email
            </button>
          </div>
        )}
      </Section>

      </>
      )}

      {shows('archive') && videosPhotosSection(true)}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-surface-ink">
        {mode === 'edit' && (!section || section === 'overview') ? (
          // The show's fate, kept apart from its details. Each acts at once,
          // with a confirm.
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-body-3">
            {form.status === 'scheduled' && !isPastShow && (
              <button
                type="button"
                onClick={() => handleStatusChange('cancelled')}
                disabled={statusBusy}
                className="cursor-pointer hover:text-accent-red hover:underline disabled:opacity-50"
              >
                Cancel show
              </button>
            )}
            {form.status === 'cancelled' && (
              <button
                type="button"
                onClick={() => handleStatusChange('scheduled')}
                disabled={statusBusy}
                className="cursor-pointer hover:text-accent-red hover:underline disabled:opacity-50"
              >
                Restore show
              </button>
            )}
            <button type="button" onClick={handleDelete} className="text-accent-red cursor-pointer hover:underline">
              Delete show
            </button>
          </div>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-3">
          {saved && <span role="status" className="text-body-3 font-bold">Saved ✓</span>}
          <button
            type="submit"
            disabled={submitting}
            className={buttonClassName('primary', 's')}
          >
            {submitting
              ? 'Saving...'
              : mode === 'create'
                ? 'Create show'
                : 'Save changes'}
          </button>
        </div>
      </div>
    </form>
    </>
  );
}
