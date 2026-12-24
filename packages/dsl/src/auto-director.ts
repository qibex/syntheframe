import type { Act, CamAct } from "./actions";
import type { Framing } from "./episode";
import type { Emotion } from "./emotions";

/**
 * Детермінований Auto-Director: автоматична кінематографічна камера для
 * вертикального 9:16 мультсеріалу. Чиста функція (без DOM/GSAP) — результат
 * однаковий у прев'ю та фінальному рендері.
 *
 * Правила:
 * - Перша репліка сцени: короткий загальний план (zoom 1.05, 0.8с) → наїзд на спікера.
 * - Зміна спікера: shot/reverse shot — швидкий `whip` (0.18с) на того, хто говорить.
 * - Емоційні акценти (`shock`/`angry`/`manic`): різкий наїзд + мікро-тряска.
 * - Довга репліка (>2.5с): повільний кінематографічний push-in (+4% за репліку).
 * - Якщо для репліки вже є ручна `cam`-дія в `acts` — авто-камера для неї не генерується.
 */

export interface DirectorLineLike {
  id: string;
  who: string;
  e: Emotion;
  /** Реальна (або fallback) тривалість репліки в секундах */
  durationSec: number;
}

export interface DirectorInput {
  lines: readonly DirectorLineLike[];
  /** Ручні дії сцени (для придушення авто-камери на репліках із ручною камерою) */
  manualActs?: readonly Act[];
  framing?: Framing;
}

/** Базові зуми Auto-Director за планом кадру сцени (збалансовані під насичений 9:16 кадр без вильоту облич). */
export const DIRECTOR_ZOOM: Readonly<
  Record<Framing, { speaker: number; emotional: number }>
> = {
  wide: { speaker: 1.18, emotional: 1.32 },
  medium: { speaker: 1.12, emotional: 1.24 },
  closeup: { speaker: 1.06, emotional: 1.15 },
};

const EMOTIONAL_ACCENT: ReadonlySet<Emotion> = new Set(["shock", "angry", "manic"]);
const LONG_LINE_SEC = 2.5;
const SLOW_PUSH_RATIO = 1.04;

function anchorRef(at: string): string {
  return at.replace(/^(after:|before:)/, "");
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

let seq = 0;
function autoCam(
  partial: Omit<CamAct, "do" | "dt" | "dur" | "id"> & { dt?: number; dur?: number }
): CamAct {
  seq += 1;
  const { dt = 0, dur = 0.6, ...rest } = partial;
  return {
    id: `auto_cam_${seq}`,
    dt,
    dur,
    do: "cam",
    ...rest,
  } as CamAct;
}

/** Генерує авто-камерні дії сцени. Порядок і ID детерміновані відносно входу. */
export function directSceneCamera(input: DirectorInput): CamAct[] {
  if (input.lines.length === 0) return [];
  seq = 0;

  const framing: Framing = input.framing ?? "medium";
  const zooms = DIRECTOR_ZOOM[framing];

  // Репліки, для яких автор вручну задав камеру, — Auto-Director мовчить.
  const manualCamLineIds = new Set<string>();
  for (const act of input.manualActs ?? []) {
    if (act.do !== "cam") continue;
    const ref = anchorRef(act.at);
    if (ref !== "start" && ref !== "end") manualCamLineIds.add(ref);
  }

  const out: CamAct[] = [];
  let currentZoom = 1.05;
  let prevWho: string | null = null;

  input.lines.forEach((line, idx) => {
    const manual = manualCamLineIds.has(line.id);

    if (idx === 0) {
      // Короткий загальний план на старті сцени (якщо немає ручної камери).
      if (!manual) {
        out.push(
          autoCam({ at: "start", dur: 0.8, shot: "wide", zoom: 1.05 })
        );
      }
    }

    const speakerChanged = prevWho !== null && prevWho !== line.who;
    const emotional = EMOTIONAL_ACCENT.has(line.e);

    if (!manual) {
      if (idx === 0 || speakerChanged) {
        // Shot / reverse shot на спікера. Перша репліка стартує після короткого
        // загального плану (dt = 0.8с), щоб камерні твіни не накладалися.
        out.push(
          autoCam({
            at: line.id,
            dt: idx === 0 ? 0.8 : 0,
            dur: idx === 0 ? 0.8 : 0.18,
            shot: idx === 0 ? "zoom_in" : "whip",
            zoom: zooms.speaker,
            target: line.who,
          })
        );
        currentZoom = zooms.speaker;
      }

      if (emotional && !(idx === 0 || speakerChanged)) {
        // Різкий наїзд на емоційному акценті того ж спікера.
        out.push(
          autoCam({
            at: line.id,
            dur: 0.3,
            shot: "zoom_in",
            zoom: zooms.emotional,
            target: line.who,
          })
        );
        currentZoom = zooms.emotional;
      } else if (emotional && (idx === 0 || speakerChanged)) {
        // Спікер щойно змінився на емоційній репліці — одразу максимальний наїзд.
        out[out.length - 1] = {
          ...out[out.length - 1]!,
          zoom: zooms.emotional,
          dur: 0.3,
        };
        currentZoom = zooms.emotional;
      }

      if (line.durationSec > LONG_LINE_SEC) {
        // Анти-статика: повільний push-in протягом довгої репліки.
        const pushed = round3(currentZoom * SLOW_PUSH_RATIO);
        const pushDelay = idx === 0 ? 1.6 : 0.4;
        out.push(
          autoCam({
            at: line.id,
            dt: pushDelay,
            dur: round3(Math.max(0.5, line.durationSec - pushDelay)),
            shot: "zoom",
            zoom: pushed,
            target: line.who,
          })
        );
        currentZoom = pushed;
      }
    }

    if (emotional && !manual) {
      // Тряска починається після наїзду/whipe, не перетинаючись із ним.
      const shakeDelay =
        idx === 0 ? 1.1 : speakerChanged ? 0.3 : 0.3;
      out.push(
        autoCam({
          at: line.id,
          dt: shakeDelay,
          dur: 0.25,
          shot: "shake",
          p: 2,
        })
      );
    }

    prevWho = line.who;
  });

  return out;
}
