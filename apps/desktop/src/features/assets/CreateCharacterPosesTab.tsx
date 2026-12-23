import type { HandPose } from "@syntheframe/dsl";
import { Check, Code2, Trash2, Upload } from "lucide-react";

export interface CreateCharacterPosesTabProps {
  slotFiles: Record<string, File>;
  onAssignSlotFile: (slotKey: string, file: File | null) => void;
}

const POSE_DEFS: ReadonlyArray<{
  pose: HandPose;
  labelUk: string;
  descUk: string;
}> = [
  {
    pose: "stand",
    labelUk: "Базова стійка (stand)",
    descUk: "Нейтральне положення рук уздовж тіла",
  },
  {
    pose: "point",
    labelUk: "Вказує рукою (point)",
    descUk: "Акцент у діалозі або звинувачення співрозмовника",
  },
  {
    pose: "shrug",
    labelUk: "Знизує плечима (shrug)",
    descUk: "Обидві долоні розведені вбік + нахил голови",
  },
  {
    pose: "facepalm",
    labelUk: "Фейспалм (facepalm)",
    descUk: "Долоня на обличчі для комедійних реакцій",
  },
  {
    pose: "hold_phone",
    labelUk: "Тримає смартфон (hold_phone)",
    descUk: "Скролінг стрічки / показ екрана в кадрі",
  },
];

export function CreateCharacterPosesTab({
  slotFiles,
  onAssignSlotFile,
}: CreateCharacterPosesTabProps) {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="rounded-2xl border border-custom-fg/25 bg-custom-bg/45 p-3 text-xs">
        <p className="flex items-center gap-1.5 font-semibold text-custom-fg">
          <Code2 className="h-3.5 w-3.5" />
          Пози працюють і без додаткових малюнків (0 токенів)
        </p>
        <p className="mt-0.5 text-[11px] text-on-surface-variant">
          Для кожної пози вже є готова кодова GSAP-анімація суглобів. Але якщо у вас є окремо намальований ракурс або рука для конкретної пози — завантажте її сюди для 100% авторської деталізації.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        {POSE_DEFS.map((p) => {
          const fullKey = `pose:${p.pose}:full`;
          const armKey = `pose:${p.pose}:arm_right`;
          const fullFile = slotFiles[fullKey];
          const armFile = slotFiles[armKey];

          return (
            <div
              key={p.pose}
              className="flex flex-col gap-2 rounded-2xl border border-outline-variant bg-surface p-3 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-semibold text-on-surface">
                    {p.labelUk}
                  </span>
                  <p className="text-[11px] text-on-surface-variant">
                    {p.descUk}
                  </p>
                </div>
                <span className="rounded-full bg-surface-elevated px-2 py-0.5 font-mono text-[10px] text-primary">
                  {fullFile || armFile ? "Свій арт" : "GSAP-код"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-xl bg-canvas px-2.5 py-1.5">
                  <span className="flex min-w-0 items-center gap-1 truncate text-[11px] text-on-surface-variant">
                    {fullFile && <Check className="h-3 w-3 shrink-0 text-success" />}
                    <span className="truncate">
                      {fullFile ? fullFile.name : "Ціла поза (full PNG/SVG)"}
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    <label className="cursor-pointer rounded-lg bg-surface-elevated px-2 py-1 text-[10px] font-medium text-primary hover:bg-surface-hover">
                      <Upload className="inline h-3 w-3" /> Файл
                      <input
                        type="file"
                        accept=".png,.webp,.svg"
                        className="hidden"
                        onChange={(e) =>
                          onAssignSlotFile(fullKey, e.target.files?.[0] ?? null)
                        }
                      />
                    </label>
                    {fullFile && (
                      <button
                        type="button"
                        onClick={() => onAssignSlotFile(fullKey, null)}
                        className="text-on-surface-variant hover:text-error"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-canvas px-2.5 py-1.5">
                  <span className="flex min-w-0 items-center gap-1 truncate text-[11px] text-on-surface-variant">
                    {armFile && <Check className="h-3 w-3 shrink-0 text-success" />}
                    <span className="truncate">
                      {armFile ? armFile.name : "Або лише права рука"}
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    <label className="cursor-pointer rounded-lg bg-surface-elevated px-2 py-1 text-[10px] font-medium text-primary hover:bg-surface-hover">
                      <Upload className="inline h-3 w-3" /> Файл
                      <input
                        type="file"
                        accept=".png,.webp,.svg"
                        className="hidden"
                        onChange={(e) =>
                          onAssignSlotFile(armKey, e.target.files?.[0] ?? null)
                        }
                      />
                    </label>
                    {armFile && (
                      <button
                        type="button"
                        onClick={() => onAssignSlotFile(armKey, null)}
                        className="text-on-surface-variant hover:text-error"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
