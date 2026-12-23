import { useRef, useState } from "react";
import { slugifyLatinId, type BackgroundMeta } from "@syntheframe/dsl";
import { Image as ImageIcon, Upload, X } from "lucide-react";
import { uploadBackgroundApi } from "../../lib/assets-api";

export interface UploadBackgroundModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (meta: BackgroundMeta) => void;
  onToast: (msg: string) => void;
}

export function UploadBackgroundModal({
  open,
  onClose,
  onUploaded,
  onToast,
}: UploadBackgroundModalProps) {
  const [nameUk, setNameUk] = useState("");
  const [customId, setCustomId] = useState("");
  const [ambientTint, setAmbientTint] = useState("#1A2338");
  const [tintOpacity, setTintOpacity] = useState(0.18);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const effectiveId = customId.trim() || slugifyLatinId(nameUk || "room_night");

  function handleSelectFile(f: File | null) {
    if (!f) return;
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    if (!nameUk.trim()) {
      setNameUk(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!nameUk.trim() || !file) {
      onToast("Вкажіть назву та виберіть зображення фону 9:16");
      return;
    }

    setSaving(true);
    const form = new FormData();
    form.append("nameUk", nameUk.trim());
    form.append("id", effectiveId);
    form.append("ambientTint", ambientTint);
    form.append("tintOpacity", String(tintOpacity));
    form.append("file", file);

    const res = await uploadBackgroundApi(form);
    setSaving(false);

    if (res.ok && res.meta) {
      onUploaded(res.meta);
      onToast(`Фон «${res.meta.nameUk}» збережено у workspace/assets/backgrounds/`);
      setNameUk("");
      setCustomId("");
      setFile(null);
      setPreviewUrl(null);
      onClose();
    } else {
      onToast(res.error ?? "Не вдалося завантажити фон");
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Додати новий фон сцени"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="studio-glass flex w-full max-w-md flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-outline-variant pb-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-primary" />
            <h2 className="font-display text-base font-semibold text-on-surface">
              Додати фон 9:16
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-surface-elevated text-on-surface-variant hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleSelectFile(e.dataTransfer.files[0] ?? null);
          }}
          onClick={() => inputRef.current?.click()}
          className="relative flex aspect-[9/11] max-h-48 w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border border-dashed border-outline bg-canvas p-4 text-center transition-colors hover:border-primary"
        >
          {previewUrl ? (
            <>
              <img
                src={previewUrl}
                alt="Прев'ю фону"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{ backgroundColor: ambientTint, opacity: tintOpacity }}
              />
              <span className="relative rounded-full bg-canvas/80 px-2.5 py-1 text-[11px] font-medium text-on-surface backdrop-blur-md">
                {file?.name}
              </span>
            </>
          ) : (
            <>
              <Upload className="h-6 w-6 text-primary" />
              <p className="text-xs font-medium text-on-surface">
                Перетягніть PNG / WebP / SVG (9:16)
              </p>
              <p className="text-[11px] text-on-surface-variant">
                Або клікніть, щоб вибрати файл
              </p>
            </>
          )}
          <input
            ref={inputRef}
            type="file"
            accept=".png,.webp,.svg,.jpg,.jpeg"
            onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
            className="hidden"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-on-surface-variant">Назва фону</span>
            <input
              type="text"
              value={nameUk}
              onChange={(e) => setNameUk(e.target.value)}
              placeholder="напр. Нічна кімната 3:00"
              className="select-text rounded-xl border border-outline-variant bg-canvas px-3 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-on-surface-variant">ID для DSL</span>
            <input
              type="text"
              value={customId}
              onChange={(e) => setCustomId(e.target.value)}
              placeholder={effectiveId}
              className="select-text rounded-xl border border-outline-variant bg-canvas px-3 py-1.5 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
            />
          </label>
        </div>

        <div className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-3 rounded-xl border border-outline-variant bg-canvas p-3">
          <label className="flex items-center gap-2 text-xs text-on-surface-variant">
            <input
              type="color"
              value={ambientTint}
              onChange={(e) => setAmbientTint(e.target.value)}
              className="h-6 w-7 cursor-pointer rounded bg-transparent"
            />
            <span>Тон сцени</span>
          </label>
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-[10px] text-on-surface-variant">
              <span>Інтенсивність тонування</span>
              <span className="tabular-timecode">{Math.round(tintOpacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.6}
              step={0.02}
              value={tintOpacity}
              onChange={(e) => setTintOpacity(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-primary"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2">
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
            {saving ? "Завантаження..." : "Зберегти фон"}
          </button>
        </div>
      </form>
    </div>
  );
}
