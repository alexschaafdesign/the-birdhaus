import { NextResponse, after } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { sql } from '@/lib/db';
import { parseSeriesMemberships, setShowSeries } from '@/lib/series';
import { TV_FEED_TAG } from '@/lib/tv-feed';
import {
  ISO_DATE_RE,
  isValidBandsInput,
  isValidVideosInput,
  isValidAudioInput,
  normalizePhotographerInput,
  normalizeBandIds,
  normalizeTargetBandCount,
  slugify,
  bandsJoinFragment,
  videosJoinFragment,
  SHOW_COLUMNS,
} from '@/lib/shows';
import {
  resolveShowBandEntries,
  resolvePhotoBandIds,
  resolveVideoBandIds,
  setShowBands,
  stripSetNotes,
  toShowBandPairs,
} from '@/lib/bands';
import { resolveShowVideos, setShowVideos, setVideoBands } from '@/lib/videos';
import {
  isValidSoundEngineersInput,
  setShowSoundEngineers,
  type ShowSoundEngineer,
} from '@/lib/sound-engineers';
import { getAdminSession, requireAdmin } from '@/lib/admin-session';
import { notifySoundEngineerNeeded } from '@/lib/sound-queue';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const rows = await sql`
    select ${sql(SHOW_COLUMNS)}, date::text as date, ${bandsJoinFragment()}, ${videosJoinFragment()}
    from shows
    order by shows.date desc
  `;
  return NextResponse.json(rows);
}

function nullableTrim(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await request.json().catch(() => null);

  const title = nullableTrim(body?.title);
  if (!title) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  }

  const date = typeof body?.date === 'string' ? body.date : '';
  if (!ISO_DATE_RE.test(date)) {
    return NextResponse.json({ error: 'Date is required (YYYY-MM-DD)' }, { status: 400 });
  }

  const slugInput = nullableTrim(body?.slug);
  const slug = slugify(slugInput || `${date}-${title}`);
  if (!slug) {
    return NextResponse.json({ error: 'Could not derive a slug from title/date' }, { status: 400 });
  }

  const bands = normalizeBandIds(body?.bands === undefined ? [] : body.bands);
  if (!isValidBandsInput(bands)) {
    return NextResponse.json({ error: 'Invalid bands' }, { status: 400 });
  }

  const videos = normalizeBandIds(body?.videos === undefined ? [] : body.videos);
  if (!isValidVideosInput(videos)) {
    return NextResponse.json({ error: 'Invalid videos' }, { status: 400 });
  }

  const audio = body?.audio === undefined ? [] : body.audio;
  if (!isValidAudioInput(audio)) {
    return NextResponse.json({ error: 'Invalid audio' }, { status: 400 });
  }

  const soundEngineers = body?.soundEngineers ?? [];
  if (!isValidSoundEngineersInput(soundEngineers)) {
    return NextResponse.json({ error: 'Invalid sound engineers' }, { status: 400 });
  }

  const photographer = normalizePhotographerInput(body?.photographer);
  const assignedPhotographerId =
    typeof body?.assignedPhotographerId === 'number' && Number.isFinite(body.assignedPhotographerId)
      ? body.assignedPhotographerId
      : null;
  const rsvpForm = body?.rsvpForm === undefined ? true : Boolean(body.rsvpForm);
  const announced = Boolean(body?.announced);
  const targetBandCount = normalizeTargetBandCount(body?.targetBandCount);
  const advanceSent = Boolean(body?.advanceSent);
  // Opt-in: only flagged shows go in the sound-coverage queue (and email it).
  const needsSoundEngineer = Boolean(body?.needsSoundEngineer);
  const titleInLists = Boolean(body?.titleInLists);
  const seriesMemberships = parseSeriesMemberships(body?.series);
  if (seriesMemberships === 'invalid') {
    return NextResponse.json({ error: 'Invalid series' }, { status: 400 });
  }

  try {
    const row = await sql.begin(async (tx) => {
      const resolvedBands = await resolveShowBandEntries(bands, tx);
      const resolvedVideos = resolveVideoBandIds(videos, resolvedBands);
      const resolvedVideoRows = await resolveShowVideos(resolvedVideos, tx);
      const photos = resolvePhotoBandIds(body?.photos, resolvedBands);

      // TEMPORARY: dual-write for migration safety. Remove once Part C in TODO.md is executed.
      // This JSONB write is superseded by show_bands — see resolveShowBandEntries/setShowBands.
      const bandsJson = tx.json(stripSetNotes(resolvedBands));
      // TEMPORARY: dual-write for migration safety. Remove once Part C in TODO.md is executed.
      // This JSONB write is superseded by show_videos/band_videos — see resolveShowVideos/setShowVideos.
      const videosJson = tx.json(resolvedVideos);

      const [row] = await tx`
        insert into shows (
          slug, title, date, doors_time, show_time, flyer, bands, description,
          photographer, photographer_id, rsvp_url, ticket_url, external_ticket_url, rsvp_form,
          videos, audio, photos, photo_folder, photo_credit, content_markdown, announced,
          sound_engineer_name, door_person_name, target_band_count, advance_sent, needs_sound_engineer,
          confirmation_note, title_in_lists,
          rsvp_email_subject, rsvp_email_body, donation_email_subject, donation_email_body
        )
        values (
          ${slug}, ${title}, ${date}, ${nullableTrim(body.doorsTime)}, ${nullableTrim(body.showTime)},
          ${nullableTrim(body.flyer)}, ${bandsJson}, ${nullableTrim(body.description)},
          ${tx.json(photographer)}, ${assignedPhotographerId}, ${nullableTrim(body.rsvpUrl)}, ${nullableTrim(body.ticketUrl)},
          ${nullableTrim(body.externalTicketUrl)}, ${rsvpForm},
          ${videosJson}, ${tx.json(audio)}, ${tx.json(photos)},
          ${nullableTrim(body.photoFolder)}, ${nullableTrim(body.photoCredit)},
          ${typeof body.content === 'string' ? body.content : ''}, ${announced},
          ${nullableTrim(body.soundEngineerName)}, ${nullableTrim(body.doorPersonName)}, ${targetBandCount}, ${advanceSent}, ${needsSoundEngineer},
          ${nullableTrim(body.confirmationNote)}, ${titleInLists},
          ${nullableTrim(body.rsvpEmailSubject)}, ${nullableTrim(body.rsvpEmailBody)},
          ${nullableTrim(body.donationEmailSubject)}, ${nullableTrim(body.donationEmailBody)}
        )
        returning ${tx(SHOW_COLUMNS)}, bands, videos, date::text as date
      `;
      await setShowBands(Number(row.id), toShowBandPairs(resolvedBands), tx);
      await setShowVideos(Number(row.id), resolvedVideoRows, tx);
      for (const v of resolvedVideoRows) {
        await setVideoBands(v.videoId, v.bandIds, tx);
      }
      await setShowSoundEngineers(Number(row.id), soundEngineers as ShowSoundEngineer[], tx);
      if (seriesMemberships) await setShowSeries(Number(row.id), seriesMemberships, tx);
      return row;
    });
    revalidatePath('/shows/[id]', 'page');
    revalidatePath('/bands/[slug]', 'page');
    revalidatePath('/');
    revalidatePath('/bands');
    // A show dated today is tonight's TV program — drop the feed cache so the
    // next /api/tv poll re-reads. (Unconditional: a date edited to/from today
    // matters too; a far-future show just costs one extra poll read.)
    revalidateTag(TV_FEED_TAG, { expire: 0 });
    if (needsSoundEngineer) {
      const actor = await getAdminSession();
      after(() => notifySoundEngineerNeeded(Number(row.id), actor?.userId ?? null));
    }
    return NextResponse.json(row, { status: 201 });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'A show with this slug already exists' }, { status: 409 });
    }
    if (error instanceof Error && 'constraint_name' in error && error.constraint_name === 'show_series_series_id_fkey') {
      return NextResponse.json({ error: 'That series no longer exists' }, { status: 400 });
    }
    throw error;
  }
}
