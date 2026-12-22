'use client';

import { YouTubeFrame } from '@/components/night/YouTubeFrame';
import { PlayMark, VideoStill } from './VideoStill';
import { useSoloPlayer } from './useSoloPlayer';

// One set's video in a contact strip: its still, which plays in place.
export function StripVideo({ youtube, label, zoom }: { youtube: string; label: string; zoom?: number }) {
  const { playing, play } = useSoloPlayer();
  if (playing) return <YouTubeFrame youtube={youtube} title={label} autoplay />;
  return (
    <button
      type="button"
      onClick={play}
      aria-label={`Play ${label}`}
      className="group bg-surface-ink-raised focus-visible:outline-accent-brick relative block aspect-video w-full cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-2"
    >
      <VideoStill youtube={youtube} zoom={zoom} />
      <PlayMark />
    </button>
  );
}
