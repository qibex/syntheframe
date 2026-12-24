import { useEffect, useMemo, useRef, useState } from "react";
import {
  MIN_VIDEO_DURATION_SEC,
  buildScopedLineKey,
  resolveEpisodeTimeline,
  type CharacterProfile,
  type SceneDsl,
} from "@syntheframe/dsl";
import { AssetsScreen } from "./components/assets/AssetsScreen";
import { ScriptEditorColumn } from "./components/editor/ScriptEditorColumn";
import { HyperFramesPreview } from "./components/preview/HyperFramesPreview";
import { ProjectsScreen } from "./components/projects/ProjectsScreen";
import { RenderQueueScreen } from "./components/queue/RenderQueueScreen";
import {
  StudioSettingsModal,
  type StudioTtsProvider,
} from "./components/shell/StudioSettingsModal";
import {
  StudioSidebar,
  type StudioNavSection,
} from "./components/shell/StudioSidebar";
import { StudioTopBar } from "./components/shell/StudioTopBar";
import { SyncTimelineDrawer } from "./components/timeline/SyncTimelineDrawer";
import { ImportDslModal } from "./features/editor/ImportDslModal";
import { SceneSetupModal } from "./features/editor/SceneSetupModal";
import { SkillsScreen } from "./features/skills/SkillsScreen";
import { useAssetsLibrary } from "./hooks/useAssetsLibrary";
import { useEpisodeStudio } from "./hooks/useEpisodeStudio";
import { useLiveCreationState } from "./hooks/useLiveCreationState";
import { useRenderQueue } from "./hooks/useRenderQueue";
import { getNextSceneNumber } from "./lib/episode-helpers";
import type { RenderJobItem } from "./lib/projects-queue-api";

export function App() {
  const [activeSection, setActiveSection] =
    useState<StudioNavSection>("editor");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sceneModalState, setSceneModalState] = useState<{
    open: boolean;
    mode: "create" | "edit";
  }>({ open: false, mode: "create" });
  const [importDslOpen, setImportDslOpen] = useState(false);
  const [ttsProvider, setTtsProvider] = useState<StudioTtsProvider>(() => {
    const saved = window.localStorage.getItem("syntheframe:ttsProvider");
    if (
      saved === "gemini-tts" ||
      saved === "edge-tts" ||
      saved === "piper" ||
      saved === "elevenlabs"
    ) {
      return saved;
    }
    return "edge-tts";
  });
  const [geminiApiKey, setGeminiApiKey] = useState<string>(
    () => window.localStorage.getItem("syntheframe:geminiApiKey") ?? ""
  );
  const [geminiTtsModel, setGeminiTtsModel] = useState<string>(
    () =>
      window.localStorage.getItem("syntheframe:geminiTtsModel") ||
      "gemini-3.8-flash-tts"
  );
  const [vaApiEnabled, setVaApiEnabled] = useState(true);
  const [liveCreationEnabled, setLiveCreationEnabled] = useState(() => {
    const saved = window.localStorage.getItem("syntheframe:liveCreationView");
    return saved !== "0";
  });
  const [completedResultJobId, setCompletedResultJobId] = useState<string | null>(
    null
  );
  const knownJobStatusRef = useRef<Map<string, RenderJobItem["status"]>>(
    new Map()
  );
  const lastFollowedLiveSceneRef = useRef<number | null>(null);

  const renderTtsConfig = useMemo(
    () => ({
      ttsProvider,
      geminiApiKey,
      geminiModel: geminiTtsModel,
    }),
    [ttsProvider, geminiApiKey, geminiTtsModel]
  );
  const studio = useEpisodeStudio(ttsProvider, {
    apiKey: geminiApiKey,
    model: geminiTtsModel,
  });
  const assets = useAssetsLibrary(studio.showToast);
  const queue = useRenderQueue(
    activeSection === "queue",
    studio.showToast,
    renderTtsConfig
  );
  const activeRenderJob =
    queue.jobs.find((j) => j.status === "running" || j.status === "queued") ?? null;
  const currentEpisodeActiveJob = useMemo(
    () =>
      queue.jobs.find(
        (j) =>
          j.episode_id === studio.episode.id &&
          (j.status === "running" || j.status === "queued")
      ) ?? null,
    [queue.jobs, studio.episode.id]
  );
  const activeRenderJobId = currentEpisodeActiveJob?.id ?? null;
  const liveTimeline = useMemo(
    () =>
      activeRenderJobId
        ? resolveEpisodeTimeline(studio.episode, {
            fps: 24,
            lineGapSec: 0.2,
            sceneGapSec: 0.25,
            audioByLineId: studio.audioCache,
            minDurationSec: MIN_VIDEO_DURATION_SEC,
          })
        : null,
    [activeRenderJobId, studio.episode, studio.audioCache]
  );
  const liveState = useLiveCreationState(
    currentEpisodeActiveJob,
    liveTimeline,
    liveCreationEnabled
  );
  const liveSceneIndex = liveState?.sceneIndex ?? null;
  const liveSegment =
    liveState && liveTimeline
      ? liveTimeline.scenes[liveState.sceneIndex] ??
        liveTimeline.scenes[0] ??
        null
      : null;

  useEffect(() => {
    if (!liveCreationEnabled || liveSceneIndex === null) {
      lastFollowedLiveSceneRef.current = null;
      return;
    }
    // Перемикаємо сцену лише коли її змінює сам live-процес, не заважаючи
    // користувачу вручну переглядати інші сцени під час рендеру.
    if (lastFollowedLiveSceneRef.current === liveSceneIndex) return;
    lastFollowedLiveSceneRef.current = liveSceneIndex;
    if (liveSceneIndex < 0 || liveSceneIndex >= studio.scenes.length) return;
    if (liveSceneIndex !== studio.activeSceneIndex) {
      studio.selectScene(liveSceneIndex);
    }
    // studio.selectScene навмисно не в списку: він перестворюється щорендеру.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    liveCreationEnabled,
    liveSceneIndex,
    studio.activeSceneIndex,
    studio.scenes.length,
  ]);

  useEffect(() => {
    setCompletedResultJobId(null);
  }, [studio.episode.id]);

  useEffect(() => {
    const previous = knownJobStatusRef.current;
    let newlyCompletedId: string | null = null;
    for (const job of queue.jobs) {
      const oldStatus = previous.get(job.id);
      if (
        job.episode_id === studio.episode.id &&
        job.status === "completed" &&
        oldStatus !== undefined &&
        oldStatus !== "completed"
      ) {
        newlyCompletedId = job.id;
      }
      previous.set(job.id, job.status);
    }
    const activeCurrent = queue.jobs.find(
      (j) =>
        j.episode_id === studio.episode.id &&
        (j.status === "running" || j.status === "queued")
    );
    if (activeCurrent) {
      setCompletedResultJobId(null);
      return;
    }
    if (newlyCompletedId) {
      setCompletedResultJobId(newlyCompletedId);
    }
  }, [queue.jobs, studio.episode.id]);

  const liveRevealedLineIds = useMemo(() => {
    if (!liveState) return undefined;
    const keys = new Set(liveState.revealedLineKeys);
    return new Set(
      studio.currentScene.lines
        .filter((line) =>
          keys.has(buildScopedLineKey(studio.currentScene.id, line.id))
        )
        .map((line) => line.id)
    );
  }, [liveState, studio.currentScene]);

  const liveActiveLocalLineId =
    liveState && liveState.sceneId === studio.currentScene.id
      ? liveState.localLineId
      : null;

  const previewScene = liveSegment?.scene ?? studio.currentScene;
  const previewTimeline =
    liveSegment?.localTimeline ?? studio.resolvedTimeline;
  const previewTotalSec = liveSegment?.durationSec ?? studio.totalSec;
  const previewTimeSec =
    liveSegment && liveState
      ? Math.max(
          0,
          Math.min(
            liveSegment.durationSec,
            liveState.previewTimeSec - liveSegment.startSec
          )
        )
      : studio.currentTimeSec;
  const previewIsPlaying = liveState
    ? liveState.status === "running"
    : studio.isPlaying;
  const previewActiveTiming = liveSegment
    ? previewTimeline.lines.find(
        (line) => line.lineId === liveState?.localLineId
      ) ?? undefined
    : studio.activeTiming;
  const previewActiveLine = liveSegment
    ? previewActiveTiming
      ? previewScene.lines.find((line) => line.id === previewActiveTiming.lineId)
      : undefined
    : studio.activeLine;

  const newResultJob = useMemo(() => {
    if (!liveCreationEnabled || !completedResultJobId) return null;
    return (
      queue.jobs.find(
        (job) =>
          job.id === completedResultJobId && job.status === "completed"
      ) ?? null
    );
  }, [liveCreationEnabled, completedResultJobId, queue.jobs]);

  const nextSceneNumber = useMemo(
    () => getNextSceneNumber(studio.scenes),
    [studio.scenes]
  );

  const voiceByCharId = useMemo<Record<string, string>>(
    () =>
      Object.fromEntries(
        assets.library.characters.map(({ rig }) => [
          rig.id,
          rig.ttsVoice ?? "uk-UA-OstapNeural",
        ])
      ),
    [assets.library.characters]
  );

  function handleChangeTtsProvider(next: StudioTtsProvider) {
    setTtsProvider(next);
    window.localStorage.setItem("syntheframe:ttsProvider", next);
  }

  function handleChangeGeminiApiKey(next: string) {
    setGeminiApiKey(next);
    window.localStorage.setItem("syntheframe:geminiApiKey", next);
  }

  function handleChangeGeminiTtsModel(next: string) {
    setGeminiTtsModel(next);
    window.localStorage.setItem("syntheframe:geminiTtsModel", next);
  }

  function handleToggleLiveCreation() {
    setCompletedResultJobId(null);
    setLiveCreationEnabled((prev) => {
      const next = !prev;
      window.localStorage.setItem(
        "syntheframe:liveCreationView",
        next ? "1" : "0"
      );
      return next;
    });
  }

  async function handleCopyAiStudioPrompt(prompt: string) {
    try {
      await navigator.clipboard.writeText(prompt);
      studio.showToast("Промпт для Google AI Studio скопійовано в буфер обміну");
    } catch {
      studio.showToast("Не вдалося скопіювати промпт");
    }
  }

  const characterProfiles = useMemo<CharacterProfile[]>(
    () =>
      assets.library.characters.map(({ rig }) => ({
        id: rig.id,
        nameUk: rig.nameUk,
        shortUk: rig.nameUk.trim().slice(0, 2).toUpperCase() || rig.id.slice(0, 2).toUpperCase(),
        accentHex: rig.palette.primary,
        roleUk: rig.archetype === "robot" ? "Робот" : "Персонаж",
      })),
    [assets.library.characters]
  );

  async function handleSubmitSceneModal(scene: SceneDsl) {
    if (sceneModalState.mode === "create") {
      await studio.createSceneWithSetup(scene);
    } else {
      await studio.updateCurrentSceneSetup(scene);
    }
    setSceneModalState((prev) => ({ ...prev, open: false }));
  }

  async function handleQueueRender(
    episodeId = studio.episode.id,
    nextSection: StudioNavSection | null = "queue"
  ) {
    setCompletedResultJobId(null);
    const ok = await queue.enqueueEpisode(episodeId);
    if (ok && nextSection) {
      setActiveSection(nextSection);
    }
  }

  async function handleOpenEpisodeInEditor(episodeId: string) {
    await studio.loadEpisode(episodeId);
    setActiveSection("editor");
  }

  return (
    <div className="studio-ambient flex h-screen w-screen flex-col overflow-hidden bg-canvas text-on-surface">
      <StudioTopBar
        episodeTitle={studio.episode.title ?? studio.episode.id}
        currentTimeSec={studio.currentTimeSec}
        totalTimeSec={studio.totalSec}
        dirtyCount={studio.dirtyCount}
        saveState={studio.saveState}
        activeRenderJob={activeRenderJob}
        onOpenQueue={() => setActiveSection("queue")}
        onSyncAllDirty={() => void studio.syncAllDirty()}
        onRenderMp4={() => void handleQueueRender(studio.episode.id, "editor")}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <StudioSidebar
          activeSection={activeSection}
          queuedJobsCount={queue.activeCount}
          onSelectSection={setActiveSection}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {activeSection === "editor" && (
          <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="flex min-h-0 min-w-0 flex-col overflow-hidden">
              <ScriptEditorColumn
                scenes={studio.scenes}
                activeSceneIndex={studio.activeSceneIndex}
                activeLineId={studio.activeLine?.id ?? ""}
                playingLineId={studio.playingLineId}
                dirtyLineIds={studio.dirtyLineSet}
                syncingLineIds={studio.syncingLineSet}
                audioCache={studio.audioCache}
                timings={studio.timings}
                characters={characterProfiles}
                voiceByCharId={voiceByCharId}
                geminiTtsModel={geminiTtsModel}
                onSelectScene={studio.selectScene}
                onAddScene={() => setSceneModalState({ open: true, mode: "create" })}
                onEditScene={() => setSceneModalState({ open: true, mode: "edit" })}
                onDeleteScene={(sceneId) => void studio.deleteScene(sceneId)}
                onImportDsl={() => setImportDslOpen(true)}
                onSelectBeat={(_, startSec) => studio.seekTo(startSec)}
                onAddBeat={studio.addBeat}
                onDeleteBeat={studio.deleteBeat}
                onChangeText={studio.updateBeatText}
                onChangeEmotion={studio.updateBeatEmotion}
                onChangeSpeaker={studio.updateBeatSpeaker}
                onChangeVoiceStyle={studio.updateBeatVoiceStyle}
                onUploadManualAudio={(lineId, file, opts) =>
                  void studio.uploadManualBeatAudio(lineId, file, opts)
                }
                onClearManualAudio={studio.clearManualBeatAudio}
                onCopyAiStudioPrompt={(p) => void handleCopyAiStudioPrompt(p)}
                onAddAct={studio.addAct}
                onRemoveAct={studio.removeAct}
                onSyncBeat={(lineId) => void studio.syncBeatCache(lineId)}
                onTogglePlayBeat={studio.togglePlayBeat}
                liveActiveLineId={liveActiveLocalLineId}
                liveRevealedLineIds={liveRevealedLineIds}
                livePhaseLabel={liveState?.phaseLabel ?? null}
                liveActiveWord={liveState?.activeWord ?? null}
              />

              <SyncTimelineDrawer
                timeline={previewTimeline}
                currentTimeSec={previewTimeSec}
                onSeek={studio.seekTo}
                onUpdateActDt={studio.updateActDt}
              />
            </div>

            <HyperFramesPreview
              scene={previewScene}
              resolvedTimeline={previewTimeline}
              activeLine={previewActiveLine}
              activeTiming={previewActiveTiming}
              currentTimeSec={previewTimeSec}
              totalTimeSec={previewTotalSec}
              isPlaying={previewIsPlaying}
              subtitles={studio.subtitles}
              rigsById={assets.rigsById}
              customPresets={assets.library.customPresets}
              backgrounds={assets.library.backgrounds}
              onChangeSubtitles={studio.updateSubtitles}
              onTogglePlay={studio.togglePlay}
              onPrevBeat={studio.prevBeat}
              onNextBeat={studio.nextBeat}
              onSeek={studio.seekTo}
              liveCreationEnabled={liveCreationEnabled}
              onToggleLiveCreation={handleToggleLiveCreation}
              liveCreation={liveState}
              resultJob={newResultJob}
              renderBaseUrl={queue.baseUrl}
              onDismissResult={() => setCompletedResultJobId(null)}
            />
          </div>
        )}

        {activeSection === "assets" && (
          <AssetsScreen
            library={assets.library}
            onReloadLibrary={assets.reload}
            onUpdateRig={assets.updateRig}
            onCreateCustomPreset={assets.createCustomPreset}
            onDeleteAsset={assets.deleteAsset}
            onDeleteCustomPreset={assets.deleteCustomPreset}
            onToast={studio.showToast}
          />
        )}

        {activeSection === "skills" && (
          <SkillsScreen onToast={studio.showToast} />
        )}

        {activeSection === "projects" && (
          <ProjectsScreen
            activeEpisodeId={studio.episode.id}
            onOpenEpisodeInEditor={(id) => void handleOpenEpisodeInEditor(id)}
            onEnqueueEpisodeRender={(id) => void handleQueueRender(id)}
            onToast={studio.showToast}
          />
        )}

        {activeSection === "queue" && (
          <RenderQueueScreen
            jobs={queue.jobs}
            baseUrl={queue.baseUrl}
            ramRssMb={queue.telemetry.ramRssMb}
            currentEpisodeId={studio.episode.id}
            currentEpisodeTitle={studio.episode.title ?? studio.episode.id}
            onEnqueueCurrent={() => void handleQueueRender(studio.episode.id)}
            onCancelJob={(jobId) => void queue.cancelJob(jobId)}
            onOpenFolder={(jobId) => void queue.openFolder(jobId)}
          />
        )}
      </div>

      <ImportDslModal
        open={importDslOpen}
        library={assets.library}
        onClose={() => setImportDslOpen(false)}
        onImportScene={studio.createSceneWithSetup}
        onToast={studio.showToast}
      />

      <SceneSetupModal
        open={sceneModalState.open}
        mode={sceneModalState.mode}
        initialScene={studio.currentScene}
        nextSceneNumber={nextSceneNumber}
        library={assets.library}
        onReloadLibrary={assets.reload}
        onClose={() => setSceneModalState((prev) => ({ ...prev, open: false }))}
        onSubmitScene={handleSubmitSceneModal}
        onToast={studio.showToast}
      />

      <StudioSettingsModal
        open={settingsOpen}
        health={studio.health}
        ttsProvider={ttsProvider}
        geminiApiKey={geminiApiKey}
        geminiTtsModel={geminiTtsModel}
        vaApiEnabled={vaApiEnabled}
        liveCreationEnabled={liveCreationEnabled}
        onToggleLiveCreation={handleToggleLiveCreation}
        onChangeTtsProvider={handleChangeTtsProvider}
        onChangeGeminiApiKey={handleChangeGeminiApiKey}
        onChangeGeminiTtsModel={handleChangeGeminiTtsModel}
        onToggleVaApi={() => setVaApiEnabled((v) => !v)}
        onClose={() => setSettingsOpen(false)}
      />

      {studio.toast && (
        <div
          role="status"
          className="studio-glass pointer-events-none fixed right-5 bottom-5 z-50 rounded-2xl border border-outline-variant px-4 py-2.5 text-xs font-medium text-on-surface shadow-2xl"
        >
          {studio.toast}
        </div>
      )}
    </div>
  );
}
