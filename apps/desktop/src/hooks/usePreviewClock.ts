import { useCallback, useEffect, useRef, useState } from "react";
import type { ComputedBeatTiming } from "../lib/timeline-mock";

export function usePreviewClock(
  timings: ComputedBeatTiming[],
  totalSec: number,
  activeBeatIndex: number
) {
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [singleBeatEndSec, setSingleBeatEndSec] = useState<number | null>(null);
  const [playingLineId, setPlayingLineId] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  const activeAudioLineRef = useRef<string | null>(null);

  const ensureAudioElement = useCallback((): HTMLAudioElement => {
    if (!audioElRef.current) {
      const el = new Audio();
      el.preload = "auto";
      audioElRef.current = el;
    }
    return audioElRef.current;
  }, []);

  const stopAudioElement = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    activeAudioLineRef.current = null;
  }, []);

  // Передзавантаження WAV-файлів поточної сцени в кеш браузера
  useEffect(() => {
    for (const beat of timings) {
      if (beat.audioUrl && !preloadedUrlsRef.current.has(beat.audioUrl)) {
        preloadedUrlsRef.current.add(beat.audioUrl);
        void fetch(beat.audioUrl).catch(() => undefined);
      }
    }
  }, [timings]);

  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.removeAttribute("src");
        audioElRef.current = null;
      }
      activeAudioLineRef.current = null;
    };
  }, []);

  // Синхронізація єдиного HTML5 Audio (.wav) із поточною реплікою під час програвання
  useEffect(() => {
    if (!isPlaying) {
      stopAudioElement();
      return;
    }

    const currentBeat = timings.find(
      (b) => currentTimeSec >= b.startSec && currentTimeSec < b.endSec - 0.04
    );

    if (!currentBeat?.audioUrl) {
      if (activeAudioLineRef.current) {
        stopAudioElement();
      }
      return;
    }

    if (activeAudioLineRef.current !== currentBeat.lineId) {
      const audio = ensureAudioElement();
      const offset = Math.max(0, currentTimeSec - currentBeat.startSec);
      if (audio.src !== new URL(currentBeat.audioUrl, window.location.href).href) {
        audio.src = currentBeat.audioUrl;
      }
      audio.currentTime = offset;
      activeAudioLineRef.current = currentBeat.lineId;
      void audio.play().catch(() => {
        // Браузер може заблокувати автоплей без жесту користувача
      });
    }
  }, [isPlaying, currentTimeSec, timings, ensureAudioElement, stopAudioElement]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    function tick(now: number) {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      setCurrentTimeSec((prev) => {
        const next = prev + dt;
        if (singleBeatEndSec !== null && next >= singleBeatEndSec) {
          setIsPlaying(false);
          setSingleBeatEndSec(null);
          setPlayingLineId(null);
          return singleBeatEndSec;
        }
        if (next >= totalSec) {
          setIsPlaying(false);
          setPlayingLineId(null);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, singleBeatEndSec, totalSec]);

  const stopAndReset = useCallback(() => {
    stopAudioElement();
    setIsPlaying(false);
    setPlayingLineId(null);
    setSingleBeatEndSec(null);
    setCurrentTimeSec(0);
  }, [stopAudioElement]);

  const seekTo = useCallback(
    (sec: number) => {
      stopAudioElement();
      setSingleBeatEndSec(null);
      setCurrentTimeSec(Math.max(0, Math.min(totalSec, sec)));
    },
    [totalSec, stopAudioElement]
  );

  const togglePlay = useCallback(() => {
    setSingleBeatEndSec(null);
    setPlayingLineId(null);
    setIsPlaying((v) => !v);
  }, []);

  const togglePlayBeat = useCallback(
    (lineId: string, startSec: number) => {
      const beat = timings.find((b) => b.lineId === lineId);
      if (isPlaying && playingLineId === lineId) {
        stopAudioElement();
        setIsPlaying(false);
        setPlayingLineId(null);
        setSingleBeatEndSec(null);
        return;
      }
      stopAudioElement();
      setCurrentTimeSec(startSec);
      setPlayingLineId(lineId);
      setSingleBeatEndSec(beat ? beat.endSec : startSec + 2);
      setIsPlaying(true);
    },
    [isPlaying, playingLineId, timings, stopAudioElement]
  );

  const prevBeat = useCallback(() => {
    stopAudioElement();
    const prevIdx = Math.max(0, activeBeatIndex - 1);
    setCurrentTimeSec(timings[prevIdx]?.startSec ?? 0);
  }, [activeBeatIndex, timings, stopAudioElement]);

  const nextBeat = useCallback(() => {
    stopAudioElement();
    const nextIdx = Math.min(timings.length - 1, activeBeatIndex + 1);
    setCurrentTimeSec(timings[nextIdx]?.startSec ?? 0);
  }, [activeBeatIndex, timings, stopAudioElement]);

  return {
    currentTimeSec,
    isPlaying,
    playingLineId,
    stopAndReset,
    seekTo,
    togglePlay,
    togglePlayBeat,
    prevBeat,
    nextBeat,
  };
}
