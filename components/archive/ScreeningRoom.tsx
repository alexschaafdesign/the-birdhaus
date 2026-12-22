'use client';

import Link from 'next/link';
import { useState } from 'react';
import { buttonClassName } from '@/components/ui/Button';
import { YouTubeFrame } from '@/components/night/YouTubeFrame';
import { PlayMark, VideoStill } from './VideoStill';
import { useSoloPlayer } from './useSoloPlayer';

// The archive's player: one big screen and a queue of the newest sets. Nothing
// loads from YouTube's player until someone presses play. Picking a set from
// the queue, Next set and Surprise me all play straight away.
//
// It stays short on purpose, so the start of the full archive shows under it
// without scrolling: from lg the picture's height follows the window's, and on
// phones the queue is one sideways row. The queue ends in a link down to it.

export type Screening = {
  /** The set's catalogue id, "BH-260925-2". */
  id: string;
  nightId: string;
  band: string;
  /** "FRI 25 SEP 2026" */
  date: string;
  youtube: string;
  zoom?: number;
};

const QUEUE = 25;

export function ScreeningRoom({
  sets,
  nights,
}: {
  sets: Screening[];
  /** How many nights the list under the player (#past-shows) holds. */
  nights: number;
}) {
  const [index, setIndex] = useState(0);
  const { playing, play } = useSoloPlayer();
  const now = sets[index] ?? sets[0];
  if (!now) return null;

  const label = `${now.band}, ${now.nightId}`;
  const show = (i: number) => {
    setIndex(i);
    play();
  };
  // Any set in the archive but this one.
  const surprise = () => show((index + 1 + Math.floor(Math.random() * (sets.length - 1))) % sets.length);

  return (
    <section
      aria-label="Screening room"
      className="bg-surface-ink text-text-secondary -mx-4 grid grid-cols-[minmax(0,1fr)] gap-4 p-4 [--screen-w:min(48vw,calc(clamp(16rem,100svh-36rem,34rem)*16/9))] sm:-mx-8 sm:px-8 sm:py-6 lg:grid-cols-[var(--screen-w)_minmax(0,1fr)] lg:gap-x-6 xl:grid-cols-[var(--screen-w)_minmax(0,1fr)_22rem]"
    >
      <div className="min-w-0">
        {playing ? (
          <YouTubeFrame key={now.youtube} youtube={now.youtube} title={label} autoplay />
        ) : (
          <button
            type="button"
            onClick={play}
            aria-label={`Play ${label}`}
            className="group bg-surface-ink-raised focus-visible:outline-accent-brick relative block aspect-video w-full cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <VideoStill youtube={now.youtube} zoom={now.zoom} eager />
            <PlayMark large />
          </button>
        )}
      </div>
      <div className="flex min-w-0 flex-col justify-between gap-4 sm:max-lg:flex-row sm:max-lg:items-end">
        <div aria-live="polite" className="flex min-w-0 flex-col gap-1.5">
          <p className="text-data-caption-13 flex flex-wrap gap-x-4 leading-[1.4] tracking-[--spacing(0.375)]">
            <span className="text-accent-brick font-bold">{now.nightId}</span>
            <span>{now.date}</span>
          </p>
          <h2 className="text-display-3 text-text-inverse leading-none break-words uppercase">{now.band}</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {sets.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => show((index + 1) % sets.length)}
                // Phones have the queue right under it; one row of buttons.
                className={`${buttonClassName('secondary-on-ink', 's')} max-sm:hidden`}
              >
                NEXT SET
              </button>
              <button type="button" onClick={surprise} className={buttonClassName('secondary-on-ink', 's')}>
                SURPRISE ME
              </button>
            </>
          )}
          <Link href={`/shows/${now.nightId}#${now.id}`} className={buttonClassName('primary-on-ink', 's')}>
            WHOLE NIGHT →
          </Link>
        </div>
      </div>

      {/* From lg the queue takes the player's height and scrolls inside it. */}
      <div className="relative min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:col-start-3 xl:row-span-1">
        <div className="flex flex-col lg:absolute lg:inset-0">
          <ol
            aria-label="Latest sets"
            className="flex overflow-x-auto [scrollbar-color:var(--color-text-muted)_transparent] [scrollbar-width:thin] lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto"
          >
            {sets.slice(0, QUEUE).map((s, i) => {
              const on = i === index;
              return (
                <li key={s.id} className="border-line-ink w-36 shrink-0 lg:w-auto lg:border-b">
                  <button
                    type="button"
                    onClick={() => show(i)}
                    aria-current={on ? 'true' : undefined}
                    className={`focus-visible:outline-accent-brick flex h-full w-full cursor-pointer flex-col gap-2 p-2 text-left lg:flex-row lg:items-center lg:gap-4 focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                      on ? 'bg-surface-paper text-surface-ink' : 'ui-hover:bg-surface-ink-raised'
                    }`}
                  >
                    <span className="bg-surface-ink-raised relative block aspect-video w-full shrink-0 lg:w-28 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://i.ytimg.com/vi/${s.youtube}/mqdefault.jpg`}
                        alt=""
                        loading="lazy"
                        style={s.zoom ? { transform: `scale(${s.zoom})` } : undefined}
                        className="absolute inset-0 size-full object-cover"
                      />
                    </span>
                    <span className="flex min-w-0 flex-col gap-1">
                      <span
                        className={`text-data-caption-13-bold leading-[1.4] font-bold tracking-[--spacing(0.375)] ${on ? 'text-accent-red' : 'text-accent-brick'}`}
                      >
                        {s.nightId}
                      </span>
                      <span className="text-ui-nav-item-14 leading-[1.3] tracking-[--spacing(0.25)] break-words uppercase">
                        {s.band}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <a
            href="#past-shows"
            className="border-surface-paper text-text-inverse text-data-caption-13-bold border-2 hover:bg-surface-paper hover:text-surface-ink focus-visible:outline-accent-brick flex shrink-0 items-center justify-between gap-4 p-3 leading-[1.4] font-bold tracking-[--spacing(0.375)] focus-visible:outline-2 focus-visible:-outline-offset-2"
          >
            <span>{nights > 1 ? `SEE ALL ${nights} NIGHTS BELOW` : 'SEE MORE BELOW'}</span>
            <span aria-hidden>↓</span>
          </a>
        </div>
      </div>
    </section>
  );
}
