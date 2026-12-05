"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface Preview {
  /** The pick playing now, if any. */
  playing: string | null;
  toggle: (id: string, url: string) => void;
}

/** One shared player for Apple's 30-second previews: starting one stops the last. */
export const usePreview = (): Preview => {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(
    () => () => {
      audio.current?.pause();
      audio.current = null;
    },
    []
  );

  const toggle = useCallback(
    (id: string, url: string) => {
      const player = (audio.current ??= new Audio());
      if (playing === id) {
        player.pause();
        setPlaying(null);
        return;
      }
      player.pause();
      player.src = url;
      player.onended = () => setPlaying(null);
      player.onerror = () => setPlaying(null);
      setPlaying(id);
      void player.play().catch(() => setPlaying(null));
    },
    [playing]
  );

  return { playing, toggle };
};
