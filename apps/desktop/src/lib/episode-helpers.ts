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

export function getNextSceneNumber(scenes: SceneDsl[]): number {
  let maxNumber = 0;
  for (const scene of scenes) {
    const match = scene.id.match(/^(?:sc_|ep_s|s)(\d+)/i);
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n)) maxNumber = Math.max(maxNumber, n);
    }
  }
  return Math.max(maxNumber, scenes.length) + 1;
}

export function buildNextLineId(scene: SceneDsl, sceneIndex: number): string {
  const match = scene.id.match(/^(?:sc_|ep_s|s)(\d+)/i);
  const num = String(match?.[1] ? Number(match[1]) : sceneIndex + 1).padStart(2, "0");
  const existing = new Set(scene.lines.map((l) => l.id));
  let k = scene.lines.length + 1;
  while (existing.has(`s${num}_l${k}`)) k++;
  return `s${num}_l${k}`;
}

export function buildNewSceneTemplate(
  nextIndex: number,
  defaults?: { bg?: string; characterId?: string }
): {
  scene: SceneDsl;
  firstLineId: string;
} {
  const nextNum = String(nextIndex).padStart(2, "0");
  const firstLineId = `s${nextNum}_l1`;
  const characterId = defaults?.characterId ?? "ray";
  const bg = defaults?.bg ?? "lab_workbench";
  return {
    firstLineId,
    scene: {
      id: `sc_${nextNum}`,
      title: `Сцена ${nextNum}`,
      bg,
      cam: "wide",
      cast: [{ id: characterId, slot: "left", flip: false }],
      lines: [
        {
          id: firstLineId,
          who: characterId,
          e: "calm",
          t: "Нова сцена готова до запису реплік.",
        },
      ],
      acts: [],
    },
  };
}
