import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  SAMPLE_EPISODE_DSL,
  applyActDt,
  type Act,
  type BeatSyncArtifact,
  type Emotion,
  type EpisodeDsl,
  type SceneDsl,
  type SubtitleConfig,
} from "@syntheframe/dsl";
import type { SaveSyncState } from "../components/shell/StudioTopBar";
import {
  DEFAULT_SUBTITLES,
  buildNewSceneTemplate,
  buildNextLineId,
  ensureScenes,
  getNextSceneNumber,
  removeLineAndOrphanActs,
  replaceSceneInEpisode,
} from "../lib/episode-helpers";
import {
  fetchEpisodeById,
  fetchSidecarHealth,
  loadLocalEpisodeBackup,
  saveEpisodeToSidecar,
  syncBeatWithSidecar,
  uploadManualBeatAudioWithSidecar,
  type SidecarHealth,
} from "../lib/sidecar";
import { createSceneApi, deleteSceneApi, patchSceneApi } from "../lib/assets-api";
import { fetchEpisodesList } from "../lib/projects-queue-api";
import { buildSceneResolvedTimeline } from "../lib/timeline-mock";
import { usePreviewClock } from "./usePreviewClock";

const ACTIVE_EPISODE_STORAGE_KEY = "syntheframe:activeEpisodeId";

export function useEpisodeStudio(
  ttsProvider: string,
  geminiConfig?: { apiKey?: string; model?: string }
) {
  const [episode, setEpisode] = useState<EpisodeDsl>(SAMPLE_EPISODE_DSL);
  const [dirtyLines, setDirtyLines] = useState<string[]>(["l2"]);
  const [audioCache, setAudioCache] = useState<Record<string, BeatSyncArtifact>>({});
  const [syncingIds, setSyncingIds] = useState<string[]>([]);
  const [activeSceneIndex, setActiveSceneIndex] = useState<number>(1);
  const [health, setHealth] = useState<SidecarHealth | null>(null);
  const [saveState, setSaveState] = useState<SaveSyncState>("idle");
  const [toast, setToast] = useState<string | null>(null);

  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => setToast(msg), []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      const savedEpisodeId = window.localStorage.getItem(ACTIVE_EPISODE_STORAGE_KEY);
      try {
        const [h, episodes] = await Promise.all([
          fetchSidecarHealth(),
          fetchEpisodesList(),
        ]);
        if (cancelled) return;
        setHealth(h);

        const targetId =
          (savedEpisodeId && episodes.some((e) => e.id === savedEpisodeId)
            ? savedEpisodeId
            : episodes[0]?.id) ?? SAMPLE_EPISODE_DSL.id;

        const stored = await fetchEpisodeById(targetId);
        if (cancelled) return;
        window.localStorage.setItem(ACTIVE_EPISODE_STORAGE_KEY, stored.id);
        const allScenes = ensureScenes(stored.dsl);
        setEpisode({ ...stored.dsl, scenes: allScenes });
        setDirtyLines(stored.dirtyLines);
        setAudioCache(stored.audioCache);
        setActiveSceneIndex(0);
        setSaveState("saved-sqlite");
      } catch {
        if (cancelled) return;
        const backupId = savedEpisodeId || SAMPLE_EPISODE_DSL.id;
        const backup = loadLocalEpisodeBackup(backupId);
        if (backup) {
          const allScenes = ensureScenes(backup.dsl);
          setEpisode({ ...backup.dsl, scenes: allScenes });
          setDirtyLines(backup.dirtyLines);
          setActiveSceneIndex(0);
          setSaveState("saved-local");
        }
      } finally {
        if (!cancelled) hydratedRef.current = true;
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const scheduleSave = useCallback((nextEp: EpisodeDsl, nextDirty: string[]) => {
    if (!hydratedRef.current) return;
    setSaveState("saving");
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      const res = await saveEpisodeToSidecar(nextEp.id, nextEp, nextDirty);
      setSaveState(res.persistedToSqlite ? "saved-sqlite" : "saved-local");
    }, 320);
  }, []);

  const scenes = useMemo(() => ensureScenes(episode), [episode]);
  const safeSceneIdx = Math.min(activeSceneIndex, Math.max(0, scenes.length - 1));
  const currentScene = scenes[safeSceneIdx]!;
  const resolvedTimeline = useMemo(
    () => buildSceneResolvedTimeline(currentScene, audioCache),
    [currentScene, audioCache]
  );

  const timings = resolvedTimeline.lines;
  const totalSec = resolvedTimeline.totalDurationSec;
  const [activeBeatHint, setActiveBeatHint] = useState(0);
  const clock = usePreviewClock(
    timings,
    totalSec,
    activeBeatHint,
    resolvedTimeline.acts
  );

  const activeBeatIndex = useMemo(() => {
    for (let i = timings.length - 1; i >= 0; i--) {
      if (clock.currentTimeSec >= (timings[i]?.startSec ?? 0) - 0.02) return i;
    }
    return 0;
  }, [timings, clock.currentTimeSec]);

  useEffect(() => setActiveBeatHint(activeBeatIndex), [activeBeatIndex]);

  const activeLine = currentScene.lines[activeBeatIndex] ?? currentScene.lines[0];
  const activeTiming = timings[activeBeatIndex] ?? timings[0];

  const applySceneUpdate = useCallback(
    (updater: (scene: SceneDsl) => SceneDsl, nextDirtyUpdater?: (prev: string[]) => string[]) => {
      setEpisode((prevEp) => {
        const nextEp = replaceSceneInEpisode(prevEp, safeSceneIdx, updater);
        setDirtyLines((prevDirty) => {
          const nextDirty = nextDirtyUpdater ? nextDirtyUpdater(prevDirty) : prevDirty;
          scheduleSave(nextEp, nextDirty);
          return nextDirty;
        });
        return nextEp;
      });
    },
    [safeSceneIdx, scheduleSave]
  );

  const syncBeatCache = useCallback(
    async (lineId: string) => {
      const targetLine = scenes.flatMap((s) => s.lines).find((l) => l.id === lineId);
      if (!targetLine) return;
      setSyncingIds((prev) => Array.from(new Set([...prev, lineId])));
      try {
        const artifact = await syncBeatWithSidecar({
          lineId,
          episodeId: episode.id,
          character: targetLine.who,
          emotion: targetLine.e,
          text: targetLine.t,
          provider: ttsProvider,
          geminiApiKey: geminiConfig?.apiKey || undefined,
          geminiModel: geminiConfig?.model || undefined,
          voiceStyle: targetLine.voiceStyle,
          manualAudioHash: targetLine.manualAudioHash,
        });
        setAudioCache((prev) => ({ ...prev, [lineId]: artifact }));
        setDirtyLines((prev) => prev.filter((id) => id !== lineId));
        setSaveState("saved-sqlite");
        showToast(
          artifact.cached
            ? `З кешу tts_cache за ${artifact.elapsedMs} мс · ${artifact.words.length} сл · ${artifact.visemes.length} візем`
            : `Згенеровано WAV (${artifact.provider}) · ${artifact.durationSec.toFixed(1)}с · ${artifact.visemes.length} візем`
        );
      } catch (err) {
        showToast(err instanceof Error ? `Sidecar недоступний: ${err.message}` : "Помилка синхронізації аудіо");
      } finally {
        setSyncingIds((prev) => prev.filter((id) => id !== lineId));
      }
    },
    [scenes, episode.id, ttsProvider, geminiConfig?.apiKey, geminiConfig?.model, showToast]
  );

  const uploadManualBeatAudio = useCallback(
    async (
      lineId: string,
      file: File,
      options: { trimSilence: boolean; normalize: boolean; speed: number; gainDb: number }
    ) => {
      const targetLine = scenes.flatMap((s) => s.lines).find((l) => l.id === lineId);
      if (!targetLine) return;
      setSyncingIds((prev) => Array.from(new Set([...prev, lineId])));
      try {
        const { beat, manualAudioHash } = await uploadManualBeatAudioWithSidecar({
          lineId,
          episodeId: episode.id,
          character: targetLine.who,
          emotion: targetLine.e,
          text: targetLine.t,
          file,
          trimSilence: options.trimSilence,
          normalize: options.normalize,
          speed: options.speed,
          gainDb: options.gainDb,
        });
        setAudioCache((prev) => ({ ...prev, [lineId]: beat }));
        applySceneUpdate(
          (sc) => ({
            ...sc,
            lines: sc.lines.map((l) =>
              l.id === lineId ? { ...l, manualAudioHash } : l
            ),
          }),
          (prev) => prev.filter((id) => id !== lineId)
        );
        setSaveState("saved-sqlite");
        showToast(
          `Імпортовано озвучку (${file.name}) · ${beat.durationSec.toFixed(1)}с · ${beat.visemes.length} візем`
        );
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : "Помилка імпорту ручної озвучки"
        );
      } finally {
        setSyncingIds((prev) => prev.filter((id) => id !== lineId));
      }
    },
    [scenes, episode.id, applySceneUpdate, showToast]
  );

  const clearManualBeatAudio = useCallback(
    (lineId: string) => {
      applySceneUpdate(
        (sc) => ({
          ...sc,
          lines: sc.lines.map((l) => {
            if (l.id !== lineId) return l;
            const next = { ...l };
            delete next.manualAudioHash;
            return next;
          }),
        }),
        (prev) => Array.from(new Set([...prev, lineId]))
      );
      showToast("Ручну озвучку скинуто — натисніть «Оновити» для авто-TTS");
    },
    [applySceneUpdate, showToast]
  );

  const updateBeatVoiceStyle = useCallback(
    (lineId: string, voiceStyle: string) => {
      applySceneUpdate((sc) => ({
        ...sc,
        lines: sc.lines.map((l) =>
          l.id === lineId
            ? { ...l, voiceStyle: voiceStyle || undefined }
            : l
        ),
      }));
    },
    [applySceneUpdate]
  );

  const syncAllDirty = useCallback(async () => {
    const targets = dirtyLines.length > 0 ? [...dirtyLines] : currentScene.lines.map((l) => l.id);
    for (const lineId of targets) await syncBeatCache(lineId);
  }, [dirtyLines, currentScene.lines, syncBeatCache]);

  const loadEpisode = useCallback(
    async (episodeId: string) => {
      try {
        const stored = await fetchEpisodeById(episodeId);
        window.localStorage.setItem(ACTIVE_EPISODE_STORAGE_KEY, stored.id);
        const allScenes = ensureScenes(stored.dsl);
        setEpisode({ ...stored.dsl, scenes: allScenes });
        setDirtyLines(stored.dirtyLines);
        setAudioCache(stored.audioCache);
        setActiveSceneIndex(0);
        clock.stopAndReset();
        setSaveState("saved-sqlite");
      } catch {
        showToast("Не вдалося завантажити обраний епізод");
      }
    },
    [clock, showToast]
  );

  const deleteScene = useCallback(
    async (sceneId: string) => {
      if (scenes.length <= 1) {
        showToast("Неможливо видалити єдину сцену епізоду");
        return;
      }
      const apiRes = await deleteSceneApi(episode.id, sceneId);
      const nextScenes =
        apiRes.ok && apiRes.dsl?.scenes
          ? apiRes.dsl.scenes
          : scenes.filter((s) => s.id !== sceneId);
      const nextEp: EpisodeDsl = apiRes.ok && apiRes.dsl
        ? { ...apiRes.dsl, scenes: nextScenes }
        : { ...episode, scenes: nextScenes };
      setEpisode(nextEp);
      setActiveSceneIndex((prev) => Math.max(0, Math.min(prev, nextScenes.length - 1)));
      clock.stopAndReset();
      if (!apiRes.ok) {
        scheduleSave(nextEp, dirtyLines);
      } else {
        setSaveState("saved-sqlite");
      }
      showToast("Сцену видалено");
    },
    [scenes, episode, clock, scheduleSave, dirtyLines, showToast]
  );

  return {
    loadEpisode,
    deleteScene,
    episode,
    scenes,
    currentScene,
    activeSceneIndex: safeSceneIdx,
    activeLine,
    activeTiming,
    timings,
    resolvedTimeline,
    resolvedActs: resolvedTimeline.acts,
    totalSec,
    currentTimeSec: clock.currentTimeSec,
    isPlaying: clock.isPlaying,
    playingLineId: clock.isPlaying ? clock.playingLineId ?? activeLine?.id ?? null : null,
    dirtyLineSet: useMemo(() => new Set(dirtyLines), [dirtyLines]),
    syncingLineSet: useMemo(() => new Set(syncingIds), [syncingIds]),
    audioCache,
    dirtyCount: dirtyLines.length,
    subtitles: episode.subtitles ?? DEFAULT_SUBTITLES,
    health,
    saveState,
    toast,
    showToast,
    seekTo: clock.seekTo,
    togglePlay: clock.togglePlay,
    togglePlayBeat: clock.togglePlayBeat,
    prevBeat: clock.prevBeat,
    nextBeat: clock.nextBeat,
    selectScene: (idx: number) => {
      clock.stopAndReset();
      setActiveSceneIndex(idx);
    },
    createSceneWithSetup: async (scene: SceneDsl) => {
      const apiRes = await createSceneApi(episode.id, scene);
      const finalScene = apiRes.ok && apiRes.scene ? apiRes.scene : scene;
      const nextScenes = [...scenes, finalScene];
      const nextEp: EpisodeDsl = { ...episode, scenes: nextScenes };
      setEpisode(nextEp);
      setActiveSceneIndex(nextScenes.length - 1);
      clock.stopAndReset();
      if (!apiRes.ok) {
        scheduleSave(nextEp, dirtyLines);
      } else {
        setSaveState("saved-sqlite");
      }
      showToast(`Створено сцену «${finalScene.title ?? finalScene.id}»`);
    },
    updateCurrentSceneSetup: async (scene: SceneDsl) => {
      const apiRes = await patchSceneApi(episode.id, scene.id, {
        title: scene.title,
        bg: scene.bg,
        cam: scene.cam,
        cast: scene.cast,
      });
      const updated = apiRes.ok && apiRes.scene ? apiRes.scene : scene;
      const nextEp = replaceSceneInEpisode(episode, safeSceneIdx, (sc) => ({
        ...sc,
        title: updated.title,
        bg: updated.bg,
        cam: updated.cam,
        cast: updated.cast,
      }));
      setEpisode(nextEp);
      if (!apiRes.ok) {
        scheduleSave(nextEp, dirtyLines);
      } else {
        setSaveState("saved-sqlite");
      }
      showToast(`Оновлено налаштування сцени «${updated.title ?? updated.id}»`);
    },
    addScene: () => {
      const firstCastEntry = currentScene.cast[0];
      const firstCastId =
        (typeof firstCastEntry === "string" ? firstCastEntry : firstCastEntry?.id) ??
        currentScene.lines[0]?.who ??
        "ray";
      const { scene: newScene, firstLineId } = buildNewSceneTemplate(
        getNextSceneNumber(scenes),
        { bg: currentScene.bg, characterId: firstCastId }
      );
      const nextScenes = [...scenes, newScene];
      const nextEp: EpisodeDsl = { ...episode, scenes: nextScenes };
      const nextDirty = Array.from(new Set([...dirtyLines, firstLineId]));
      setEpisode(nextEp);
      setDirtyLines(nextDirty);
      setActiveSceneIndex(nextScenes.length - 1);
      clock.stopAndReset();
      scheduleSave(nextEp, nextDirty);
      showToast(`Додано «${newScene.title}»`);
    },
    addBeat: () => {
      const newId = buildNextLineId(currentScene, safeSceneIdx);
      const firstCastEntry = currentScene.cast[0];
      const speaker =
        (typeof firstCastEntry === "string" ? firstCastEntry : firstCastEntry?.id) ??
        currentScene.lines[0]?.who ??
        "ray";
      applySceneUpdate(
        (sc) => ({
          ...sc,
          lines: [
            ...sc.lines,
            { id: newId, who: speaker, e: "calm", t: "Нова репліка персонажа..." },
          ],
        }),
        (prev) => Array.from(new Set([...prev, newId]))
      );
    },
    deleteBeat: (lineId: string) =>
      applySceneUpdate((sc) => removeLineAndOrphanActs(sc, lineId), (prev) => prev.filter((id) => id !== lineId)),
    updateBeatText: (lineId: string, t: string) =>
      applySceneUpdate((sc) => ({ ...sc, lines: sc.lines.map((l) => (l.id === lineId ? { ...l, t } : l)) }), (prev) => Array.from(new Set([...prev, lineId]))),
    updateBeatEmotion: (lineId: string, e: Emotion) =>
      applySceneUpdate((sc) => ({ ...sc, lines: sc.lines.map((l) => (l.id === lineId ? { ...l, e } : l)) }), (prev) => Array.from(new Set([...prev, lineId]))),
    updateBeatSpeaker: (lineId: string, who: string) =>
      applySceneUpdate((sc) => ({ ...sc, lines: sc.lines.map((l) => (l.id === lineId ? { ...l, who } : l)) }), (prev) => Array.from(new Set([...prev, lineId]))),
    addAct: (act: Act) => applySceneUpdate((sc) => ({ ...sc, acts: [...sc.acts, act] })),
    removeAct: (actIndex: number) =>
      applySceneUpdate((sc) => ({ ...sc, acts: sc.acts.filter((_, idx) => idx !== actIndex) })),
    updateActDt: (actIndex: number, nextDt: number, commit: boolean) => {
      applySceneUpdate((sc) => applyActDt(sc, actIndex, nextDt));
      if (commit) showToast(`Оновлено кейфрейм дії (dt = ${nextDt >= 0 ? `+${nextDt}` : nextDt}с)`);
    },
    syncBeatCache,
    syncAllDirty,
    uploadManualBeatAudio,
    clearManualBeatAudio,
    updateBeatVoiceStyle,
    updateSubtitles: (nextSub: SubtitleConfig) => {
      const nextEp: EpisodeDsl = { ...episode, subtitles: nextSub };
      setEpisode(nextEp);
      scheduleSave(nextEp, dirtyLines);
    },
  };
}
