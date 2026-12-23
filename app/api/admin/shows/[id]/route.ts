import { NextResponse, after } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { sql } from '@/lib/db';
import { parseSeriesMemberships, setShowSeries } from '@/lib/series';
import { TV_FEED_TAG } from '@/lib/tv-feed';
import {
  ISO_DATE_RE,
  getNightDateCentral,
  isValidBandsInput,
  isValidVideosInput,
  isValidAudioInput,
  isValidIgnoredHealthChecksInput,
  normalizePhotographerInput,
  normalizeBandIds,
  normalizeTargetBandCount,
  slugify,
  SHOW_COLUMNS,
  type Show,
} from '@/lib/shows';
import {
  resolveShowBandEntries,
  resolvePhotoBandIds,
  resolveVideoBandIds,
  parseSetNotesInput,
  setShowBandNotes,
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
import { SITE_URL } from '@/lib/site';
import { getAdminSession, requireAdmin } from '@/lib/admin-session';
import { notifySoundEngineerNeeded } from '@/lib/sound-queue';
import { getSavedScheduleRows } from '@/lib/advance';
import { timesFromSchedule } from '@/lib/schedule-board';

// Maps the camelCase keys the client sends (matching the `Show` interface) to
// their snake_case columns for the plain text/URL fields. Fields with their own
// validation (date, slug, bands/videos/audio/photos, photographer, booleans)
// are handled separately below.
const TEXT_FIELD_MAP: Record<string, string> = {
  title: 'title',
  flyer: 'flyer',
  description: 'description',
  doorsTime: 'doors_time',
  showTime: 'show_time',
  rsvpUrl: 'rsvp_url',
  ticketUrl: 'ticket_url',
  externalTicketUrl: 'external_ticket_url',
  photoFolder: 'photo_folder',
  photoCredit: 'photo_credit',
  content: 'content_markdown',
  doorPersonName: 'door_person_name',
  confirmationNote: 'confirmation_note',
  rsvpEmailSubject: 'rsvp_email_subject',
  rsvpEmailBody: 'rsvp_email_body',
  donationEmailSubject: 'donation_email_subject',
  donationEmailBody: 'donation_email_body',
};

function parseId(id: string): number | null {
  const parsed = Number(id);
  return Number.isInteger(parsed) ? parsed : null;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  const showId = parseId(id);
  if (showId === null) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  // Plain { column, value } pairs — resolved into `tx`-bound fragments only
  // once we're inside the transaction below, since bands may need to look up
  // or create rows in the same transaction as the show write.
  const updates: Array<{ column: string; value: unknown; json?: boolean }> = [];

  for (const [clientField, column] of Object.entries(TEXT_FIELD_MAP)) {
    if (!(clientField in body)) continue;
    const value = body[clientField];
    // content_markdown is NOT NULL (defaults to ''), unlike the other nullable
    // text columns here — an empty/blank body should clear it to '', not null.
    if (clientField === 'content') {
      updates.push({ column: 'content_markdown', value: typeof value === 'string' ? value : '' });
      continue;
    }
    const trimmed = typeof value === 'string' ? value.trim() || null : null;
    if (clientField === 'title' && !trimmed) {
      return NextResponse.json({ error: 'Title cannot be empty' }, { status: 400 });
    }
    updates.push({ column, value: trimmed });
  }

  // A time the schedule sets wins over what the form sent: the form locks that
  // field, and a form opened before the schedule existed would otherwise save
  // its stale (often empty) time over it.
  if ('doorsTime' in body || 'showTime' in body) {
    const scheduleTimes = timesFromSchedule(await getSavedScheduleRows(showId));
    for (const u of updates) {
      if (u.column === 'doors_time' && scheduleTimes.doorsTime) u.value = scheduleTimes.doorsTime;
      if (u.column === 'show_time' && scheduleTimes.showTime) u.value = scheduleTimes.showTime;
    }
  }

  if ('date' in body) {
    if (typeof body.date !== 'string' || !ISO_DATE_RE.test(body.date)) {
      return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
    }
    // Once a show is announced (or past) its date is frozen with its /shows/
    // id (097): moving it is a postpone, never an edit. The form resends the
    // date on every save, so only an actual change is refused. The DB trigger
    // enforces the same rule as a backstop.
    // Past = the night is over (5am Central the morning after), as on the show page.
    const [current] = await sql<Array<{ date: string; announced: boolean }>>`
      select date::text as date, announced from shows where id = ${showId}
    `;
    if (current && current.date !== body.date) {
      const past = current.date < getNightDateCentral();
      if (current.announced || past) {
        return NextResponse.json(
          { error: `This show is ${current.announced ? 'announced' : 'past'}, so its date can't change. Use Postpone to move it to a new date.` },
          { status: 409 }
        );
      }
      updates.push({ column: 'date', value: body.date });
    }
  }

  // Cancel / un-cancel. 'postponed' is set only by the postpone route (it
  // creates the new night); setting either status here clears rescheduled_to.
  if ('status' in body) {
    if (body.status !== 'scheduled' && body.status !== 'cancelled') {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }
    updates.push({ column: 'status', value: body.status });
    updates.push({ column: 'rescheduled_to', value: null });
  }

  if ('slug' in body) {
    const slug = slugify(typeof body.slug === 'string' ? body.slug : '');
    if (!slug) {
      return NextResponse.json({ error: 'Invalid slug' }, { status: 400 });
    }
    updates.push({ column: 'slug', value: slug });

    // ticket_url embeds the slug for Square-managed shows — it's stored as
    // `${SITE_URL}/shows/${slug}/tickets` (see api/admin/shows/[id]/square).
    // If we don't rewrite it here, a slug change leaves ticket_url pointing at
    // the old, now-404 slug, breaking the "Buy an advance ticket" link on the
    // show page and in the RSVP confirmation email. Only rewrite our own
    // internal tiers-page URL; a manually-entered external ticket URL is left
    // untouched. This overrides the (stale) ticketUrl the edit form re-submits.
    const [current] = await sql<{ ticket_url: string | null }[]>`
      select ticket_url from shows where id = ${showId}
    `;
    // Rows saved before SITE_URL moved to www carry the bare origin; match both.
    const prefixes = [SITE_URL, SITE_URL.replace('://www.', '://')].map((o) => `${o}/shows/`);
    const ticketUrl = current?.ticket_url;
    if (ticketUrl && prefixes.some((p) => ticketUrl.startsWith(p)) && ticketUrl.endsWith('/tickets')) {
      const newTicketUrl = `${SITE_URL}/shows/${slug}/tickets`;
      const existing = updates.find((u) => u.column === 'ticket_url');
      if (existing) existing.value = newTicketUrl;
      else updates.push({ column: 'ticket_url', value: newTicketUrl });
    }
  }

  let bandsInput: Show['bands'] | undefined;
  if ('bands' in body) {
    const normalizedBands = normalizeBandIds(body.bands);
    if (!isValidBandsInput(normalizedBands)) {
      return NextResponse.json({ error: 'Invalid bands' }, { status: 400 });
    }
    bandsInput = normalizedBands;
  }

  let setNotesInput: Array<{ bandId: number; notes: string | null }> | undefined;
  if ('setNotes' in body) {
    const parsed = parseSetNotesInput(body.setNotes);
    if (!parsed) {
      return NextResponse.json({ error: 'Invalid setNotes' }, { status: 400 });
    }
    setNotesInput = parsed;
  }

  let videosInput: unknown[] | undefined;
  if ('videos' in body) {
    const normalizedVideos = normalizeBandIds(body.videos);
    if (!isValidVideosInput(normalizedVideos)) {
      return NextResponse.json({ error: 'Invalid videos' }, { status: 400 });
    }
    videosInput = normalizedVideos as unknown[];
  }

  let soundEngineersInput: ShowSoundEngineer[] | undefined;
  if ('soundEngineers' in body) {
    if (!isValidSoundEngineersInput(body.soundEngineers)) {
      return NextResponse.json({ error: 'Invalid sound engineers' }, { status: 400 });
    }
    soundEngineersInput = (body.soundEngineers ?? []) as ShowSoundEngineer[];
  }

  if ('audio' in body) {
    if (!isValidAudioInput(body.audio)) {
      return NextResponse.json({ error: 'Invalid audio' }, { status: 400 });
    }
    updates.push({ column: 'audio', value: body.audio, json: true });
  }

  // Photos tag their set by lineup position (bandIndex), like videos, so they
  // resolve inside the transaction once the bands have real ids.
  const photosInput: unknown = 'photos' in body ? body.photos : undefined;

  if ('assignedPhotographerId' in body) {
    const value =
      typeof body.assignedPhotographerId === 'number' && Number.isFinite(body.assignedPhotographerId)
        ? body.assignedPhotographerId
        : null;
    updates.push({ column: 'photographer_id', value, json: false });
  }

  if ('photographer' in body) {
    updates.push({ column: 'photographer', value: normalizePhotographerInput(body.photographer), json: true });
  }

  if ('rsvpForm' in body) {
    updates.push({ column: 'rsvp_form', value: Boolean(body.rsvpForm) });
  }

  if ('announced' in body) {
    updates.push({ column: 'announced', value: Boolean(body.announced) });
  }

  // A private show is never announced (156's check): marking one private
  // unannounces it, and announcing one clears private.
  if (body.isPrivate === true) {
    const announced = updates.find((u) => u.column === 'announced');
    if (announced) announced.value = false;
    else updates.push({ column: 'announced', value: false });
    updates.push({ column: 'is_private', value: true });
  } else if ('isPrivate' in body || body.announced) {
    updates.push({ column: 'is_private', value: false });
  }

  if ('advanceSent' in body) {
    updates.push({ column: 'advance_sent', value: Boolean(body.advanceSent) });
  }

  if ('titleInLists' in body) {
    updates.push({ column: 'title_in_lists', value: Boolean(body.titleInLists) });
  }

  // Opt-in sound-coverage flag. Turning it on (off -> on) emails the
  // sound-coverage crew once the save commits; see lib/sound-queue.ts.
  let needsSoundEngineerTurnedOn = false;
  if ('needsSoundEngineer' in body) {
    const next = Boolean(body.needsSoundEngineer);
    if (next) {
      const [current] = await sql<Array<{ needs_sound_engineer: boolean }>>`
        select needs_sound_engineer from shows where id = ${showId}
      `;
      needsSoundEngineerTurnedOn = Boolean(current) && !current.needs_sound_engineer;
      if (!needsSoundEngineerTurnedOn) {
        console.log(`[sound-queue] no notice show=${showId} reason=already-flagged`);
      }
    }
    updates.push({ column: 'needs_sound_engineer', value: next });
  }

  // Series memberships (show_series): the full list, replaced on save.
  const seriesInput = parseSeriesMemberships(body.series);
  if (seriesInput === 'invalid') {
    return NextResponse.json({ error: 'Invalid series' }, { status: 400 });
  }

  if ('targetBandCount' in body) {
    updates.push({ column: 'target_band_count', value: normalizeTargetBandCount(body.targetBandCount) });
  }

  if ('ticketLimit' in body) {
    // null / '' clears the cap (unlimited). Otherwise a non-negative integer.
    const raw = body.ticketLimit;
    if (raw === null || raw === '') {
      updates.push({ column: 'ticket_limit', value: null });
    } else {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0) {
        return NextResponse.json({ error: 'Invalid ticketLimit' }, { status: 400 });
      }
      updates.push({ column: 'ticket_limit', value: n });
    }
  }

  if ('ignoredHealthChecks' in body) {
    if (!isValidIgnoredHealthChecksInput(body.ignoredHealthChecks)) {
      return NextResponse.json({ error: 'Invalid ignoredHealthChecks' }, { status: 400 });
    }
    updates.push({ column: 'ignored_health_checks', value: body.ignoredHealthChecks, json: true });
  }

  if (
    updates.length === 0 &&
    bandsInput === undefined &&
    videosInput === undefined &&
    photosInput === undefined &&
    soundEngineersInput === undefined &&
    setNotesInput === undefined &&
    seriesInput === undefined
  ) {
    return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
  }

  // const copy: a `let` loses its narrowing inside the transaction callback.
  const bandsToResolve = bandsInput;
  try {
    const row = await sql.begin(async (tx) => {
      let resolvedBands: Show['bands'] | undefined;
      if (bandsToResolve !== undefined) {
        resolvedBands = await resolveShowBandEntries(bandsToResolve, tx);
        // TEMPORARY: dual-write for migration safety. Remove once Part C in TODO.md is executed.
        // This JSONB write is superseded by show_bands — see resolveShowBandEntries/setShowBands.
        updates.push({ column: 'bands', value: stripSetNotes(resolvedBands), json: true });
        await setShowBands(showId, toShowBandPairs(resolvedBands), tx);
      }

      if (videosInput !== undefined) {
        const resolvedVideos = resolveVideoBandIds(videosInput, resolvedBands);
        // TEMPORARY: dual-write for migration safety. Remove once Part C in TODO.md is executed.
        // This JSONB write is superseded by show_videos/band_videos — see resolveShowVideos/setShowVideos.
        updates.push({ column: 'videos', value: resolvedVideos, json: true });
        const resolvedVideoRows = await resolveShowVideos(resolvedVideos, tx);
        await setShowVideos(showId, resolvedVideoRows, tx);
        for (const v of resolvedVideoRows) {
          await setVideoBands(v.videoId, v.bandIds, tx);
        }
      }

      if (photosInput !== undefined) {
        updates.push({ column: 'photos', value: resolvePhotoBandIds(photosInput, resolvedBands), json: true });
      }

      if (soundEngineersInput !== undefined) {
        await setShowSoundEngineers(showId, soundEngineersInput, tx);
      }

      if (seriesInput !== undefined) {
        await setShowSeries(showId, seriesInput, tx);
      }

      // After any lineup write above, so notes land on the saved show_bands rows.
      if (setNotesInput !== undefined) {
        await setShowBandNotes(showId, setNotesInput, tx);
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const assignments: any[] = updates.map((u) =>
        u.json
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ? tx`${tx(u.column)} = ${tx.json(u.value as any)}`
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          : tx`${tx(u.column)} = ${u.value as any}`
      );
      const setClause = assignments.reduce(
        (acc, fragment) => (acc === null ? fragment : tx`${acc}, ${fragment}`),
        null
      );

      // Sound engineers live only in show_sound_engineers, so a save that touches
      // *only* them leaves `updates` empty (no shows-column assignments). Fall back
      // to bumping updated_at alone so setClause is never a null fragment.
      const [row] = setClause
        ? await tx`
            update shows
            set ${setClause}, updated_at = now()
            where id = ${showId}
            returning ${tx(SHOW_COLUMNS)}, bands, videos, date::text as date
          `
        : await tx`
            update shows
            set updated_at = now()
            where id = ${showId}
            returning ${tx(SHOW_COLUMNS)}, bands, videos, date::text as date
          `;
      return row;
    });

    if (!row) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    // Show pages (and band pages, since a show edit can create/link a band)
    // are statically generated with no revalidate window — without this the
    // public site keeps serving pre-edit HTML until the next deploy.
    revalidatePath('/shows/[id]', 'page');
    revalidatePath('/bands/[slug]', 'page');
    revalidatePath('/');
    revalidatePath('/bands');
    // An edit can move a show's date onto/off today, changing tonight's TV
    // program — drop the feed cache so the next /api/tv poll re-reads.
    revalidateTag(TV_FEED_TAG, { expire: 0 });

    if (needsSoundEngineerTurnedOn) {
      const actor = await getAdminSession();
      after(() => notifySoundEngineerNeeded(showId, actor?.userId ?? null));
    }

    return NextResponse.json(row);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '23505') {
      return NextResponse.json({ error: 'A show with this slug already exists' }, { status: 409 });
    }
    if (error instanceof Error && 'constraint_name' in error && error.constraint_name === 'show_series_series_id_fkey') {
      return NextResponse.json({ error: 'That series no longer exists' }, { status: 400 });
    }
    // The 097 trigger's backstop, if the check above raced an announce.
    if (error instanceof Error && 'constraint_name' in error && error.constraint_name === 'shows_date_frozen') {
      return NextResponse.json(
        { error: "This show is announced or past, so its date can't change. Use Postpone." },
        { status: 409 }
      );
    }
    throw error;
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { id } = await params;
  const showId = parseId(id);
  if (showId === null) {
    return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
  }

  await sql`delete from shows where id = ${showId}`;
  revalidatePath('/shows/[id]', 'page');
  revalidatePath('/');
  // Deleting today's show changes tonight's TV program — drop the feed cache.
  revalidateTag(TV_FEED_TAG, { expire: 0 });
  return NextResponse.json({ ok: true });
}
