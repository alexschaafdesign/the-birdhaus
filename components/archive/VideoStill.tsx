'use client';

import { useCallback, useState } from 'react';

// A video's still. YouTube only makes the 1280px file (maxresdefault) for some
// videos; hqdefault always exists. For a missing one it answers 404 with a
// 120px grey placeholder, which a browser can show as a normal image, so both
// an error and a tiny image fall back.
//
// `zoom` crops black borders baked into a still (lib/archive/stills).
export function VideoStill({
  youtube,
  zoom = 1,
  eager = false,
}: {
  youtube: string;
  zoom?: number;
  eager?: boolean;
}) {
  const [missing, setMissing] = useState<string | null>(null);
  const check = useCallback(
    (img: HTMLImageElement | null) => {
      if (img?.complete && img.naturalWidth <= 120) setMissing(youtube);
    },
    [youtube]
  );
  const file = missing === youtube ? 'hqdefault' : 'maxresdefault';
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={youtube}
      // Also checked on mount: it may have loaded before hydration.
      ref={check}
      src={`https://i.ytimg.com/vi/${youtube}/${file}.jpg`}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      onLoad={(e) => check(e.currentTarget)}
      onError={() => setMissing(youtube)}
      style={zoom === 1 ? undefined : { transform: `scale(${zoom})` }}
      className="absolute inset-0 size-full object-cover"
    />
  );
}

// The paper square with the play mark, in a still's lower left corner so it
// never sits on a face.
export function PlayMark({ large = false }: { large?: boolean }) {
  return (
    <span
      aria-hidden
      className={`bg-surface-paper text-surface-ink group-hover:text-accent-red absolute bottom-0 left-0 flex items-center justify-center ${large ? 'size-12 sm:size-16' : 'size-8'}`}
    >
      <span
        className={`block bg-current mask-[url(/redesign/icons/play.svg)] mask-contain mask-center mask-no-repeat ${large ? 'size-5 sm:size-6' : 'size-3.5'}`}
      />
    </span>
  );
}
