import { useMemo, useState } from "react";
import type { CharacterProfile, SceneDsl } from "@syntheframe/dsl";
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
import { useRenderQueue } from "./hooks/useRenderQueue";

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

  async function handleQueueRender(episodeId = studio.episode.id) {
    const ok = await queue.enqueueEpisode(episodeId);
    if (ok) {
      setActiveSection("queue");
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
        onRenderMp4={() => void handleQueueRender(studio.episode.id)}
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
              />

              <SyncTimelineDrawer
                timeline={studio.resolvedTimeline}
                currentTimeSec={studio.currentTimeSec}
                onSeek={studio.seekTo}
                onUpdateActDt={studio.updateActDt}
              />
            </div>

            <HyperFramesPreview
              scene={studio.currentScene}
              resolvedTimeline={studio.resolvedTimeline}
              activeLine={studio.activeLine}
              activeTiming={studio.activeTiming}
              currentTimeSec={studio.currentTimeSec}
              totalTimeSec={studio.totalSec}
              isPlaying={studio.isPlaying}
              subtitles={studio.subtitles}
              rigsById={assets.rigsById}
              customPresets={assets.library.customPresets}
              backgrounds={assets.library.backgrounds}
              onChangeSubtitles={studio.updateSubtitles}
              onTogglePlay={studio.togglePlay}
              onPrevBeat={studio.prevBeat}
              onNextBeat={studio.nextBeat}
              onSeek={studio.seekTo}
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
        nextSceneNumber={studio.scenes.length + 1}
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
