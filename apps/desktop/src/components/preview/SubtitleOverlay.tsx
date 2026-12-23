import type { AbsoluteWordTiming, SubtitleConfig } from "@syntheframe/dsl";

export interface SubtitleOverlayProps {
  text: string;
  speakerNameUk: string;
  beatProgress: number;
  currentTimeSec: number;
  words?: AbsoluteWordTiming[];
  config: SubtitleConfig;
}

const POSITION_CLASSES: Record<SubtitleConfig["position"], string> = {
  top: "top-12",
  center: "top-1/2 -translate-y-1/2",
  // Safe Zone 9:16: нижній пояс (84–89% висоти, MarginV ~220px @1920),
  // значно нижче підборідь/облич персонажів і вище нижнього бару Shorts/TikTok.
  bottom: "bottom-[11.5%]",
};

function resolveActiveWordIndex(
  tokens: string[],
  beatProgress: number,
  currentTimeSec: number,
  words?: AbsoluteWordTiming[]
): number {
  if (words && words.length === tokens.length && words.length > 0) {
    for (let i = words.length - 1; i >= 0; i--) {
      if (currentTimeSec >= (words[i]?.absStartSec ?? 0) - 0.01) {
        return i;
      }
    }
    return 0;
  }
  const clamped = Math.min(0.999, Math.max(0, beatProgress));
  return Math.floor(clamped * Math.max(1, tokens.length));
}

export function SubtitleOverlay({
  text,
  speakerNameUk,
  beatProgress,
  currentTimeSec,
  words,
  config,
}: SubtitleOverlayProps) {
  if (!config.enabled || !text.trim()) {
    return null;
  }

  const tokens =
    words && words.length > 0
      ? words.map((w) => w.word)
      : text.trim().split(/\s+/);

  const activeIdx = resolveActiveWordIndex(
    tokens,
    beatProgress,
    currentTimeSec,
    words
  );
  const chunkSize = 4;
  const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
  const visibleWords = tokens.slice(chunkStart, chunkStart + chunkSize);
  const posClass = POSITION_CLASSES[config.position];

  if (config.style === "comic") {
    return (
      <div
        className={`pointer-events-none absolute inset-x-2 ${posClass} flex justify-center transition-all duration-150`}
      >
        <div
          className="-rotate-1 rounded-xl border-2 border-canvas bg-white px-2.5 py-1 text-center shadow-xl"
          style={{ boxShadow: "2px 3px 0px #0A0A0C" }}
        >
          <span className="block text-[9px] font-bold tracking-wider text-canvas/65 uppercase">
            {speakerNameUk}
          </span>
          <p className="font-display text-xs leading-tight font-extrabold tracking-tight text-canvas uppercase">
            {visibleWords.map((word, idx) => {
              const globalIdx = chunkStart + idx;
              const isCurrent = globalIdx === activeIdx;
              return (
                <span
                  key={`${globalIdx}-${word}`}
                  className="mx-0.5 inline-block transition-transform duration-100"
                  style={
                    isCurrent
                      ? {
                          backgroundColor: config.highlightColor,
                          color: "#0A0A0C",
                          padding: "0 3px",
                          borderRadius: "4px",
                          transform: "scale(1.05)",
                        }
                      : undefined
                  }
                >
                  {word}
                </span>
              );
            })}
          </p>
        </div>
      </div>
    );
  }

  if (config.style === "minimal") {
    return (
      <div
        className={`pointer-events-none absolute inset-x-2.5 ${posClass} flex justify-center transition-all duration-150`}
      >
        <p className="rounded-lg bg-black/72 px-2 py-1 text-center text-[11px] leading-snug font-medium text-white backdrop-blur-md">
          {visibleWords.map((word, idx) => {
            const globalIdx = chunkStart + idx;
            const isCurrent = globalIdx === activeIdx;
            return (
              <span
                key={`${globalIdx}-${word}`}
                className="mx-0.5 inline-block transition-colors duration-100"
                style={
                  isCurrent
                    ? { color: config.highlightColor, fontWeight: 700 }
                    : undefined
                }
              >
                {word}
              </span>
            );
          })}
        </p>
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-none absolute inset-x-2 ${posClass} flex justify-center transition-all duration-150`}
    >
      <p
        className="rounded-lg bg-canvas/75 px-2.5 py-1 text-center font-display text-sm leading-tight font-bold tracking-tight text-white backdrop-blur-xs"
        style={{
          textShadow:
            "0 1.5px 4px rgba(10,10,12,0.95), -1px -1px 0 #0A0A0C, 1px -1px 0 #0A0A0C, -1px 1px 0 #0A0A0C, 1px 1px 0 #0A0A0C",
        }}
      >
        {visibleWords.map((word, idx) => {
          const globalIdx = chunkStart + idx;
          const isCurrent = globalIdx === activeIdx;
          return (
            <span
              key={`${globalIdx}-${word}`}
              className="mx-0.5 inline-block transition-transform duration-100"
              style={
                isCurrent
                  ? { color: config.highlightColor, transform: "scale(1.06)" }
                  : undefined
              }
            >
              {isCurrent ? word.toUpperCase() : word}
            </span>
          );
        })}
      </p>
    </div>
  );
}
