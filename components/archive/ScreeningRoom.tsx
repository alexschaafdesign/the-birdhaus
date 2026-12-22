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

export function ScreeningRoom({ sets }: { sets: Screening[] }) {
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
      className="bg-surface-ink text-text-secondary -mx-4 grid gap-6 px-4 py-4 sm:-mx-8 sm:gap-8 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
    >
      <div className="flex min-w-0 flex-col gap-4">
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
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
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
                  className={buttonClassName('secondary-on-ink', 's')}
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
      </div>

      {/* From lg the queue takes the player's height and scrolls inside it. */}
      <div className="relative">
        <ol
          aria-label="Latest sets"
          className="flex max-h-90 flex-col overflow-y-auto [scrollbar-color:var(--color-text-muted)_transparent] [scrollbar-width:thin] lg:absolute lg:inset-0 lg:max-h-none"
        >
          {sets.slice(0, QUEUE).map((s, i) => {
            const on = i === index;
            return (
              <li key={s.id} className="border-line-ink shrink-0 border-b">
                <button
                  type="button"
                  onClick={() => show(i)}
                  aria-current={on ? 'true' : undefined}
                  className={`focus-visible:outline-accent-brick flex w-full cursor-pointer items-center gap-4 p-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                    on ? 'bg-surface-paper text-surface-ink' : 'ui-hover:bg-surface-ink-raised'
                  }`}
                >
                  <span className="bg-surface-ink-raised relative block aspect-video w-32 shrink-0 overflow-hidden">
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
      </div>
    </section>
  );
}
