import { useEffect, useState } from "react";
import {
  normalizeCastEntry,
  slugifyLatinId,
  type CastEntryObject,
  type Framing,
  type SceneAtmosphere,
  type SceneDsl,
  type SceneForeground,
  type SceneLighting,
} from "@syntheframe/dsl";
import { Image as ImageIcon, Upload, X } from "lucide-react";
import type { AssetsLibraryPayload } from "../../lib/assets-api";
import { UploadBackgroundModal } from "../assets/UploadBackgroundModal";
import { SceneCastEditor } from "./SceneCastEditor";

export interface SceneSetupModalProps {
  open: boolean;
  mode: "create" | "edit";
  initialScene?: SceneDsl;
  nextSceneNumber: number;
  library: AssetsLibraryPayload;
  onReloadLibrary: () => Promise<void>;
  onClose: () => void;
  onSubmitScene: (scene: SceneDsl) => Promise<void>;
  onToast: (msg: string) => void;
}

export function SceneSetupModal({
  open,
  mode,
  initialScene,
  nextSceneNumber,
  library,
  onReloadLibrary,
  onClose,
  onSubmitScene,
  onToast,
}: SceneSetupModalProps) {
  const [title, setTitle] = useState("");
  const [sceneId, setSceneId] = useState("");
  const [bgId, setBgId] = useState("lab_workbench");
  const [camZoom, setCamZoom] = useState(1.0);
  const [framing, setFraming] = useState<Framing>("medium");
  const [atmosphere, setAtmosphere] = useState<SceneAtmosphere>("screen_glow");
  const [lighting, setLighting] = useState<SceneLighting>("cyan_rim");
  const [foreground, setForeground] = useState<SceneForeground>("desk_monitors");
  const [cast, setCast] = useState<CastEntryObject[]>([
    { id: "kai", slot: "left", flip: false, face: "right", e: "calm" },
  ]);
  const [uploadBgOpen, setUploadBgOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initialScene) {
      setTitle(initialScene.title ?? initialScene.id);
      setSceneId(initialScene.id);
      setBgId(initialScene.bg);
      setCamZoom(typeof initialScene.cam === "object" ? initialScene.cam.zoom : 1.0);
      setFraming(initialScene.framing ?? "medium");
      setAtmosphere(initialScene.atmosphere ?? "screen_glow");
      setLighting(initialScene.lighting ?? "cyan_rim");
      setForeground(initialScene.foreground ?? "desk_monitors");
      setCast(initialScene.cast.map(normalizeCastEntry));
    } else {
      const num = String(nextSceneNumber).padStart(2, "0");
      setTitle(`Сцена ${num}`);
      setSceneId(`ep_s${num}`);
      setBgId(library.backgrounds[0]?.meta?.id ?? library.backgrounds[0]?.id.replace(/^bg_/, "") ?? "lab_workbench");
      setCamZoom(1.0);
      setFraming("medium");
      setAtmosphere("screen_glow");
      setLighting("cyan_rim");
      setForeground("desk_monitors");
      const firstChar = library.characters[0]?.rig.id ?? "ray";
      setCast([{ id: firstChar, slot: "left", flip: false, face: "right", e: "calm" }]);
    }
  }, [open, mode, initialScene, nextSceneNumber, library.backgrounds, library.characters]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (cast.length === 0) {
      onToast("Додайте хоча б одного персонажа на сцену");
      return;
    }
    setSaving(true);
    const safeId = slugifyLatinId(sceneId || title || `sc_${nextSceneNumber}`);
    const payload: SceneDsl = {
      id: mode === "edit" && initialScene ? initialScene.id : safeId,
      title: title.trim() || `Сцена ${String(nextSceneNumber).padStart(2, "0")}`,
      bg: bgId,
      cam: {
        shot: camZoom >= 1.35 ? "close" : camZoom >= 1.12 ? "mid" : "wide",
        zoom: Math.max(1.0, camZoom),
        x: 0,
        y: 0,
      },
      framing,
      atmosphere,
      lighting,
      foreground,
      autoDirector: mode === "edit" && initialScene ? initialScene.autoDirector : undefined,
      cast,
      lines: mode === "edit" && initialScene ? initialScene.lines : [],
      acts: mode === "edit" && initialScene ? initialScene.acts : [],
    };
    await onSubmitScene(payload);
    setSaving(false);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "edit" ? "Налаштування сцени" : "Нова сцена"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="studio-glass flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-canvas shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-outline-variant px-5 py-3.5">
          <div>
            <h2 className="font-display text-base font-semibold text-on-surface">
              {mode === "edit" ? "Налаштування сцени" : "Нова сцена"}
            </h2>
            <p className="text-xs text-on-surface-variant">
              Оберіть фон 9:16, стартовий зум камери та розстановку акторів (cast)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-surface-elevated text-on-surface-variant hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">Назва сцени</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="select-text rounded-xl border border-outline-variant bg-surface px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">ID сцени</span>
              <input
                type="text"
                value={sceneId}
                disabled={mode === "edit"}
                onChange={(e) => setSceneId(e.target.value)}
                className="select-text rounded-xl border border-outline-variant bg-surface px-3 py-1.5 font-mono text-xs text-on-surface disabled:opacity-60 focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <div className="flex justify-between text-on-surface-variant">
                <span>Зум камери (`cam.z`)</span>
                <span className="tabular-timecode text-on-surface">{camZoom.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={1.0}
                max={1.45}
                step={0.05}
                value={camZoom}
                onChange={(e) => setCamZoom(Number(e.target.value))}
                className="mt-2 h-1.5 w-full cursor-pointer accent-primary"
              />
            </label>
          </div>

          {/* Композиція кадру: План, Атмосфера, Світло, 2.5D Передній план */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">План (`framing`)</span>
              <select
                value={framing}
                onChange={(e) => setFraming(e.target.value as Framing)}
                className="rounded-xl border border-outline-variant bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="medium">Medium (по пояс)</option>
                <option value="wide">Wide (повний зріст)</option>
                <option value="closeup">Closeup (крупний)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">Атмосфера</span>
              <select
                value={atmosphere}
                onChange={(e) => setAtmosphere(e.target.value as SceneAtmosphere)}
                className="rounded-xl border border-outline-variant bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="screen_glow">Світіння моніторів</option>
                <option value="neon_dust">Неоновий пил</option>
                <option value="rain">Нічний дощ</option>
                <option value="cyber_haze">Кібер-серпанок</option>
                <option value="none">Без частинок</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">Світло (`lighting`)</span>
              <select
                value={lighting}
                onChange={(e) => setLighting(e.target.value as SceneLighting)}
                className="rounded-xl border border-outline-variant bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="cyan_rim">Cyan Rim (неон)</option>
                <option value="noir_split">Noir Split (дощ)</option>
                <option value="crimson_alert">Crimson Alert (тривога)</option>
                <option value="warm_desk">Warm Desk (лампа)</option>
                <option value="neutral">Neutral</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">Передній план</span>
              <select
                value={foreground}
                onChange={(e) => setForeground(e.target.value as SceneForeground)}
                className="rounded-xl border border-outline-variant bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="desk_monitors">Стіл і чашка</option>
                <option value="kitchen_counter">Кухонна стійка</option>
                <option value="balcony_railing">Перила балкона</option>
                <option value="vignette_frame">Кіно-віньєтка</option>
                <option value="none">Без оклюзії</option>
              </select>
            </label>
          </div>

          {/* Візуальна сітка вибору фону */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-on-surface">
                Фон сцени (`bg`)
              </span>
              <button
                type="button"
                onClick={() => setUploadBgOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-surface-hover"
              >
                <Upload className="h-3 w-3" />
                Завантажити новий фон
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {library.backgrounds.map((bg) => {
                const keyId = bg.meta?.id ?? bg.id.replace(/^bg_/, "");
                const selected = bgId === keyId;
                const isImg =
                  bg.file_path.startsWith("http") || bg.file_path.startsWith("/api/");
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setBgId(keyId)}
                    className={`relative flex aspect-[16/10] flex-col items-center justify-end overflow-hidden rounded-xl border p-1.5 text-left transition-colors ${
                      selected
                        ? "border-primary ring-2 ring-primary/35"
                        : "border-outline-variant bg-surface hover:border-outline"
                    }`}
                  >
                    {isImg ? (
                      <img
                        src={bg.file_path}
                        alt={bg.name}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="absolute top-1/2 left-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 text-primary/60" />
                    )}
                    <span className="relative z-10 w-full truncate rounded-md bg-canvas/80 px-1.5 py-0.5 text-[10px] font-medium text-on-surface backdrop-blur-xs">
                      {bg.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <SceneCastEditor
            cast={cast}
            characters={library.characters}
            onChangeCast={setCast}
          />
        </div>

        <footer className="flex justify-end gap-2 border-t border-outline-variant px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-surface-elevated px-3.5 py-2 text-xs font-medium text-on-surface hover:bg-surface-hover"
          >
            Скасувати
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-secondary disabled:opacity-50"
          >
            {saving
              ? "Збереження..."
              : mode === "edit"
                ? "Зберегти сцену"
                : "Створити сцену"}
          </button>
        </footer>
      </form>

      <UploadBackgroundModal
        open={uploadBgOpen}
        onClose={() => setUploadBgOpen(false)}
        onToast={onToast}
        onUploaded={(meta) => {
          setBgId(meta.id);
          void onReloadLibrary();
        }}
      />
    </div>
  );
}
