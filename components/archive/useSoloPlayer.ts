'use client';

import { useCallback, useEffect, useId, useState } from 'react';

// One archive player at a time: starting one stops the rest, by telling them
// to go back to their still.
const EVENT = 'bh:archive-play';

export function useSoloPlayer(): { playing: boolean; play: () => void } {
  const id = useId();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const onPlay = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) setPlaying(false);
    };
    window.addEventListener(EVENT, onPlay);
    return () => window.removeEventListener(EVENT, onPlay);
  }, [id]);

  const play = useCallback(() => {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));
    setPlaying(true);
  }, [id]);

  return { playing, play };
}
