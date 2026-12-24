import { useCallback, useEffect, useRef, useState } from "react";
import type { ResolvedActTiming } from "@syntheframe/dsl";
import { getSidecarBaseUrl } from "../lib/sidecar";
import type { ComputedBeatTiming } from "../lib/timeline-mock";

function buildPreviewSfxPath(sound: string): string {
  const slug = sound
    .trim()
    .toLowerCase()
    .replace(/^sfx_/, "")
    .replace(/[^a-z0-9_-]+/g, "_");
  return `/api/media/assets/sfx/${slug}.wav`;
}

export function usePreviewClock(
  timings: ComputedBeatTiming[],
  totalSec: number,
  activeBeatIndex: number,
  sfxActs: ResolvedActTiming[] = []
) {
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [singleBeatEndSec, setSingleBeatEndSec] = useState<number | null>(null);
  const [playingLineId, setPlayingLineId] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  const activeAudioLineRef = useRef<string | null>(null);
  const activeSfxRef = useRef<Set<HTMLAudioElement>>(new Set());
  const sfxFiredRef = useRef<Set<string>>(new Set());
  const sfxEpochRef = useRef<number>(0);
  const sfxBaseUrlRef = useRef<string | null>(null);
  const prevSfxTimeRef = useRef<number>(0);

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

  const stopSfx = useCallback(() => {
    sfxEpochRef.current += 1;
    for (const el of activeSfxRef.current) {
      el.pause();
      el.removeAttribute("src");
    }
    activeSfxRef.current.clear();
  }, []);

  const resetSfx = useCallback(() => {
    stopSfx();
    sfxFiredRef.current.clear();
    prevSfxTimeRef.current = 0;
  }, [stopSfx]);

  useEffect(() => {
    let cancelled = false;
    void getSidecarBaseUrl()
      .then((base) => {
        if (!cancelled) sfxBaseUrlRef.current = base;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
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
      stopSfx();
      sfxFiredRef.current.clear();
    };
  }, [stopSfx]);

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

  // Відтворення SFX-актів у прев’ю на тих самих таймкодах, що й у фінальному міксі
  useEffect(() => {
    if (!isPlaying) {
      stopSfx();
      return;
    }
    if (prevSfxTimeRef.current > currentTimeSec + 0.05) {
      sfxFiredRef.current.clear();
    }
    prevSfxTimeRef.current = currentTimeSec;

    for (const ra of sfxActs) {
      if (ra.act.do !== "sfx") continue;
      const key = `${ra.sceneId ?? ""}:${ra.id}:${ra.actIndex}:${ra.startSec}`;
      if (sfxFiredRef.current.has(key)) continue;
      if (currentTimeSec < ra.startSec || currentTimeSec > ra.startSec + 0.2) {
        continue;
      }
      sfxFiredRef.current.add(key);
      const sound = ra.act.sound;
      const gain = Math.min(1, Math.max(0, ra.act.gain ?? 1));
      const epoch = sfxEpochRef.current;
      void (async () => {
        try {
          const base = sfxBaseUrlRef.current ?? (await getSidecarBaseUrl());
          sfxBaseUrlRef.current = base;
          if (epoch !== sfxEpochRef.current) return;
          const el = new Audio(
            `${base.replace(/\/$/, "")}${buildPreviewSfxPath(sound)}`
          );
          el.preload = "auto";
          el.volume = gain;
          activeSfxRef.current.add(el);
          el.onended = () => activeSfxRef.current.delete(el);
          if (epoch !== sfxEpochRef.current) {
            activeSfxRef.current.delete(el);
            return;
          }
          await el.play();
        } catch {
          // Відсутній SFX-файл або автоплей заблоковано браузером
        }
      })();
    }
  }, [isPlaying, currentTimeSec, sfxActs, stopSfx]);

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
    resetSfx();
    setIsPlaying(false);
    setPlayingLineId(null);
    setSingleBeatEndSec(null);
    setCurrentTimeSec(0);
  }, [stopAudioElement, resetSfx]);

  const seekTo = useCallback(
    (sec: number) => {
      stopAudioElement();
      resetSfx();
      setSingleBeatEndSec(null);
      setCurrentTimeSec(Math.max(0, Math.min(totalSec, sec)));
    },
    [totalSec, stopAudioElement, resetSfx]
  );

  const togglePlay = useCallback(() => {
    resetSfx();
    setSingleBeatEndSec(null);
    setPlayingLineId(null);
    setIsPlaying((v) => !v);
  }, [resetSfx]);

  const togglePlayBeat = useCallback(
    (lineId: string, startSec: number) => {
      const beat = timings.find((b) => b.lineId === lineId);
      if (isPlaying && playingLineId === lineId) {
        stopAudioElement();
        resetSfx();
        setIsPlaying(false);
        setPlayingLineId(null);
        setSingleBeatEndSec(null);
        return;
      }
      stopAudioElement();
      resetSfx();
      setCurrentTimeSec(startSec);
      setPlayingLineId(lineId);
      setSingleBeatEndSec(beat ? beat.endSec : startSec + 2);
      setIsPlaying(true);
    },
    [isPlaying, playingLineId, timings, stopAudioElement, resetSfx]
  );

  const prevBeat = useCallback(() => {
    stopAudioElement();
    resetSfx();
    const prevIdx = Math.max(0, activeBeatIndex - 1);
    setCurrentTimeSec(timings[prevIdx]?.startSec ?? 0);
  }, [activeBeatIndex, timings, stopAudioElement, resetSfx]);

  const nextBeat = useCallback(() => {
    stopAudioElement();
    resetSfx();
    const nextIdx = Math.min(timings.length - 1, activeBeatIndex + 1);
    setCurrentTimeSec(timings[nextIdx]?.startSec ?? 0);
  }, [activeBeatIndex, timings, stopAudioElement, resetSfx]);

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
