import type { EpisodeDsl, SceneDsl, SubtitleConfig } from "@syntheframe/dsl";

export const DEFAULT_SUBTITLES: SubtitleConfig = {
  enabled: true,
  style: "dynamic",
  highlightColor: "#FACC15",
  position: "bottom",
};

export function ensureScenes(ep: EpisodeDsl): SceneDsl[] {
  if (ep.scenes && ep.scenes.length > 0) return ep.scenes;
  return [
    {
      id: "sc_01",
      title: "Сцена 01",
      bg: ep.bg,
      cam: ep.cam,
      cast: ep.cast,
      lines: ep.lines,
      acts: ep.acts,
    },
  ];
}

export function replaceSceneInEpisode(
  prevEp: EpisodeDsl,
  sceneIdx: number,
  updater: (scene: SceneDsl) => SceneDsl
): EpisodeDsl {
  const allScenes = ensureScenes(prevEp);
  const idx = Math.min(sceneIdx, allScenes.length - 1);
  const updatedScene = updater(allScenes[idx]!);
  const nextScenes = allScenes.map((s, i) => (i === idx ? updatedScene : s));
  return {
    ...prevEp,
    bg: updatedScene.bg,
    cam: updatedScene.cam,
    cast: updatedScene.cast,
    lines: updatedScene.lines,
    acts: updatedScene.acts,
    scenes: nextScenes,
  };
}

export function removeLineAndOrphanActs(scene: SceneDsl, lineId: string): SceneDsl {
  return {
    ...scene,
    lines: scene.lines.filter((l) => l.id !== lineId),
    acts: scene.acts.filter(
      (a) =>
        a.at !== lineId &&
        a.at !== `after:${lineId}` &&
        a.at !== `before:${lineId}`
    ),
  };
}

export function buildNewSceneTemplate(nextIndex: number): {
  scene: SceneDsl;
  firstLineId: string;
} {
  const nextNum = String(nextIndex).padStart(2, "0");
  const firstLineId = `s${nextNum}_l1`;
  return {
    firstLineId,
    scene: {
      id: `sc_${nextNum}_${Date.now().toString(36)}`,
      title: `Сцена ${nextNum}`,
      bg: "lab_workbench",
      cam: "wide",
      cast: [
        { id: "kai", slot: "left", flip: false },
        { id: "mira", slot: "right", flip: true },
      ],
      lines: [
        {
          id: firstLineId,
          who: "kai",
          e: "calm",
          t: "Нова сцена готова до запису реплік.",
        },
      ],
      acts: [],
    },
  };
}
