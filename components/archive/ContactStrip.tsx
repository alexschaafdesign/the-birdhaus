import Image from 'next/image';
import Link from 'next/link';
import { PhotoCredits } from '@/components/night/NightParts';
import { SeriesTick } from '@/components/ui/SeriesTick';
import { archiveHref, ledgerDate, lineup, spread, tickOf } from '@/lib/archive';
import type { MediaFilter, Night, Photo } from '@/lib/archive';
import { imageSource } from '@/lib/image-source';
import { stillZoom } from '@/lib/archive/stills';
import { StripVideo } from './StripVideo';

// One night on the archive's ink ground: a caption line, then edge to edge a
// still per recorded set (each plays in place) and a row of the night's photos.
// A night without video leads with its photos, larger. A night with neither is
// only its caption, with the lineup in it.

const FOCUS =
  'focus-visible:outline-accent-brick focus-visible:outline-2 focus-visible:-outline-offset-2';

// Literal class strings so Tailwind generates them. Phones stack stills full
// width; six sets make two rows of three.
const STILL_COLS: Record<number, string> = {
  1: 'sm:grid-cols-2',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
  5: 'sm:grid-cols-3 lg:grid-cols-5',
};
const PHOTO_COLS: Record<number, string> = {
  4: 'sm:grid-cols-4',
  5: 'sm:grid-cols-5',
  6: 'sm:grid-cols-6',
  7: 'sm:grid-cols-7',
  8: 'sm:grid-cols-8',
};
const PHOTOS = 8;
const PHOTOS_LEADING = 6;

function PhotoTile({
  photo,
  href,
  label,
  large = false,
  className = '',
}: {
  photo: Photo;
  href: string;
  label: string;
  large?: boolean;
  className?: string;
}) {
  return (
    <li className={className}>
      <Link
        href={href}
        aria-label={label}
        className={`bg-surface-ink-raised relative block aspect-3/2 overflow-hidden transition-opacity hover:opacity-80 ${FOCUS}`}
      >
        {photo.url && (
          <Image
            {...imageSource(photo.url, large ? 1000 : 480)}
            alt=""
            fill
            sizes={large ? '(max-width: 640px) 50vw, 33vw' : '(max-width: 640px) 25vw, 13vw'}
            className="object-cover object-[50%_35%]"
          />
        )}
      </Link>
    </li>
  );
}

export function ContactStrip({
  night,
  photos,
  media,
  sample,
}: {
  night: Night;
  /** Every photo of the night, a Cloudinary folder's included. */
  photos: Photo[];
  /** The page's video/photos filter: shows only that half of the strip. */
  media: MediaFilter | null;
  sample: boolean;
}) {
  const href = archiveHref(`/shows/${night.id}`, sample);
  const videos =
    media === 'photos'
      ? []
      : [
          ...night.sets.flatMap((s) =>
            s.media.video
              ? [{ id: s.id, name: s.band, youtube: s.media.video.youtube, href: archiveHref(`/shows/${night.id}#${s.id}`, sample) }]
              : []
          ),
          ...(night.media.videos ?? []).map((v, i) => ({
            id: `${night.id}-night-${i}`,
            name: v.title || 'Full night',
            youtube: v.youtube,
            href,
          })),
        ];
  const allPhotos = media === 'video' ? [] : photos;
  const leading = videos.length === 0;
  const picked = spread(allPhotos, leading ? PHOTOS_LEADING : PHOTOS);
  const empty = videos.length === 0 && picked.length === 0;
  const summary = [
    night.sets.length > 0 && `${night.sets.length} ${night.sets.length === 1 ? 'set' : 'sets'}`,
    allPhotos.length > 0 && `${allPhotos.length} ${allPhotos.length === 1 ? 'photo' : 'photos'}`,
    empty && 'nothing posted yet',
  ]
    .filter(Boolean)
    .join(' · ');
  const photoLabel = (i: number) => `Photo ${i + 1} of ${picked.length} from ${night.id}`;

  return (
    <article className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 px-4 py-1 sm:px-8">
        <Link href={href} className={`group flex min-w-0 flex-wrap items-baseline gap-x-6 gap-y-1 ${FOCUS}`}>
          <span className="text-data-caption-13-bold text-accent-brick flex items-center gap-2.5 leading-[1.4] font-bold tracking-[--spacing(0.375)]">
            <SeriesTick series={tickOf(night)} />
            {night.id}
          </span>
          <h3 className="text-header-4 text-text-inverse leading-[1.3] uppercase underline-offset-4 group-hover:underline">
            {ledgerDate(night)} {night.date.slice(0, 4)}
          </h3>
          {/* Bands without a still have no caption of their own below. */}
          {videos.length < night.sets.length && (
            <span className="text-ui-nav-item-14 min-w-0 leading-[1.3] tracking-[--spacing(0.25)] uppercase">
              {lineup(night)}
            </span>
          )}
        </Link>
        <div className="text-data-spec-12 text-text-meta flex flex-wrap items-baseline gap-x-3 max-sm:w-full sm:ml-auto sm:gap-x-6 sm:justify-end gap-y-1 leading-[1.45] tracking-[--spacing(0.25)]">
          {/* Where the photos lead the strip, so does who took them. */}
          {leading && picked.length > 0 && night.credits.photos && (
            <p className="text-text-inverse">
              Photos by <PhotoCredits names={night.credits.photos} links={night.credits.photoLinks} ground="ink" />
            </p>
          )}
          <Link href={href} className={`hover:text-text-inverse ml-auto ${FOCUS}`}>
            {summary} →
          </Link>
        </div>
      </div>

      {videos.length > 0 && (
        <ul className={`grid gap-1 ${STILL_COLS[videos.length] ?? 'sm:grid-cols-3'}`}>
          {videos.map((v, i) => (
            <li key={v.id} className="flex min-w-0 flex-col">
              {v.youtube ? (
                <StripVideo youtube={v.youtube} label={`${v.name}, ${night.id}`} zoom={stillZoom(night.id)} />
              ) : (
                <span className="bg-surface-ink-raised block aspect-video" />
              )}
              <Link
                href={v.href}
                className={`text-ui-nav-item-14 hover:text-text-inverse py-2.5 pr-4 pl-4 leading-[1.3] tracking-[--spacing(0.25)] uppercase ${i === 0 || (videos.length > 5 && i % 3 === 0) ? 'sm:pl-8' : ''} ${FOCUS}`}
              >
                {v.name}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {picked.length > 0 &&
        (leading ? (
          <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {picked.map((p, i) => (
              <PhotoTile
                key={p.url ?? i}
                photo={p}
                href={href}
                label={photoLabel(i)}
                large
                // An odd count on a phone's two columns: the first goes wide.
                className={i === 0 && picked.length % 2 === 1 ? 'col-span-2 sm:col-span-1' : ''}
              />
            ))}
          </ul>
        ) : (
          <ul className={`grid grid-cols-4 gap-1 ${PHOTO_COLS[Math.max(picked.length, 4)]}`}>
            {picked.map((p, i) => (
              <PhotoTile key={p.url ?? i} photo={p} href={href} label={photoLabel(i)} />
            ))}
          </ul>
        ))}
    </article>
  );
}
