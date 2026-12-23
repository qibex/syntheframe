import type { Act } from "./actions";
import type { Emotion } from "./emotions";
import type { EpisodeDsl } from "./episode";

/**
 * Формує канонічний рядок для SHA-256 ключа таблиці `tts_cache`
 * за формулою `character + emotion + text` (+ `provider + voice`, якщо задано) із нормалізацією пробілів.
 */
export function buildTtsCacheInput(
  character: string,
  emotion: Emotion | string,
  text: string,
  provider?: string,
  voice?: string
): string {
  const normChar = character.trim().toLowerCase();
  const normEmotion = emotion.trim().toLowerCase();
  const normText = text.trim();
  const base = `${normChar}|${normEmotion}|${normText}`;
  const normProvider = provider?.trim().toLowerCase() ?? "";
  const normVoice = voice?.trim().toLowerCase() ?? "";
  if (!normProvider && !normVoice) return base;
  return `${base}|${normProvider}|${normVoice}`;
}

/**
 * Короткий підпис дії для чіпів редактора (ActionChipList).
 */
export function formatActChipLabel(act: Act): string {
  switch (act.do) {
    case "cam":
      return `cam: ${act.shot ?? act.type ?? "mid"}`;
    case "move":
      return `move: ${Array.isArray(act.to) ? `${act.to[0]},${act.to[1]}` : act.to}`;
    case "throw":
      return `throw: ${act.item}`;
    case "prop":
      return `prop: ${act.item}`;
    case "react":
      return `react: ${act.kind}`;
    case "emote":
      return `emote: ${act.e}`;
    case "sfx":
      return `sfx: ${act.sound}`;
    case "custom":
      return `custom: ${act.preset}`;
    case "cutaway":
      return `cutaway: ${act.assetId}`;
  }
}

/**
 * Приблизна оцінка токенів компактного JSON епізоду для LLM-статистики.
 */
export function estimateEpisodeTokens(episode: EpisodeDsl): number {
  const compactJson = JSON.stringify({
    id: episode.id,
    bg: episode.bg,
    cam: episode.cam,
    cast: episode.cast,
    lines: episode.lines,
    acts: episode.acts,
  });
  return Math.max(1, Math.ceil(compactJson.length / 3.6));
}
