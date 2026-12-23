import { useEffect, useState } from "react";
import { getDefaultRigById, type CharacterRig } from "@syntheframe/dsl";
import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Pencil,
  Plus,
  Trash2,
  Volume2,
} from "lucide-react";
import type { AssetsLibraryPayload } from "../../lib/assets-api";
import { CustomPresetsTab } from "../../components/assets/CustomPresetsTab";
import { RigInspectorPanel } from "../../components/assets/RigInspectorPanel";
import { CharacterRigSvg } from "../../components/rig/CharacterRigSvg";
import { CreateCharacterDrawer } from "../../features/assets/CreateCharacterDrawer";
import { UploadBackgroundModal } from "../../features/assets/UploadBackgroundModal";

export type AssetsTab = "characters" | "backgrounds" | "sfx" | "custom";

export interface AssetsScreenProps {
  library: AssetsLibraryPayload;
  onReloadLibrary: () => Promise<void>;
  onUpdateRig: (rig: CharacterRig, commit?: boolean) => void;
  onCreateCustomPreset: (input: {
    name: string;
    descriptionUk: string;
    fallbackAction: string;
  }) => Promise<void>;
  onDeleteAsset: (assetId: string, name?: string) => Promise<boolean>;
  onDeleteCustomPreset: (presetId: string, name?: string) => Promise<boolean>;
  onToast: (msg: string) => void;
}

interface PendingDelete {
  type: "asset" | "preset";
  id: string;
  name: string;
  kindLabel: string;
}

const TABS: ReadonlyArray<{ id: AssetsTab; labelUk: string }> = [
  { id: "characters", labelUk: "Персонажі" },
  { id: "backgrounds", labelUk: "Фони" },
  { id: "sfx", labelUk: "SFX" },
  { id: "custom", labelUk: "Пресети (Custom)" },
];

export function AssetsScreen({
  library,
  onReloadLibrary,
  onUpdateRig,
  onCreateCustomPreset,
  onDeleteAsset,
  onDeleteCustomPreset,
  onToast,
}: AssetsScreenProps) {
  const [activeTab, setActiveTab] = useState<AssetsTab>("characters");
  const [selectedRigId, setSelectedRigId] = useState<string>(
    library.characters[0]?.rig.id ?? "kai"
  );
  const [selectedLayerId, setSelectedLayerId] = useState<string>("arm_right");
  const [createCharOpen, setCreateCharOpen] = useState(false);
  const [editingRig, setEditingRig] = useState<CharacterRig | null>(null);
  const [uploadBgOpen, setUploadBgOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeCharItem =
    library.characters.find((c) => c.rig.id === selectedRigId) ??
    library.characters[0];

  useEffect(() => {
    if (
      library.characters.length > 0 &&
      !library.characters.some((c) => c.rig.id === selectedRigId)
    ) {
      setSelectedRigId(library.characters[0]!.rig.id);
    }
  }, [library.characters, selectedRigId]);

  async function handleConfirmDelete() {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    const ok =
      pendingDelete.type === "preset"
        ? await onDeleteCustomPreset(pendingDelete.id, pendingDelete.name)
        : await onDeleteAsset(pendingDelete.id, pendingDelete.name);
    setDeleting(false);
    if (ok) setPendingDelete(null);
  }

  return (
    <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <main className="flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto bg-canvas px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Категорії бібліотеки асетів"
            className="flex flex-wrap items-center gap-1 rounded-2xl bg-surface p-1"
          >
            {TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? "bg-surface-elevated text-on-surface ring-1 ring-white/8"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {tab.labelUk}
                </button>
              );
            })}
          </div>

          {activeTab === "characters" && (
            <button
              type="button"
              onClick={() => {
                setEditingRig(null);
                setCreateCharOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary transition-colors hover:bg-secondary"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Новий персонаж</span>
            </button>
          )}

          {activeTab === "backgrounds" && (
            <button
              type="button"
              onClick={() => setUploadBgOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary transition-colors hover:bg-secondary"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Додати фон</span>
            </button>
          )}
        </div>

        {activeTab === "characters" && (
          <div className="grid grid-cols-1 gap-3 pb-6 sm:grid-cols-2 xl:grid-cols-3">
            {library.characters.map(({ assetId, rig, validation }) => {
              const selected = rig.id === activeCharItem?.rig.id;
              return (
                <div key={rig.id} className="relative">
                  <button
                    type="button"
                    onClick={() => setSelectedRigId(rig.id)}
                    className={`studio-card-specular flex w-full flex-col gap-2.5 rounded-2xl p-3 text-left transition-colors ${
                      selected
                        ? "bg-surface-elevated ring-1 ring-primary/50"
                        : "bg-surface hover:bg-surface-elevated/80"
                    }`}
                  >
                    <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl bg-canvas p-2">
                      <CharacterRigSvg rig={rig} className="h-full w-full" />
                      <span
                        title={
                          validation.valid
                            ? "Риг готовий до рендеру"
                            : `Не вистачає: ${validation.missingLayers.join(", ")}`
                        }
                        className={`absolute top-2 left-2 inline-flex h-5 w-5 items-center justify-center rounded-full ${
                          validation.valid
                            ? "bg-success-container text-success"
                            : "bg-warning-container text-warning"
                        }`}
                      >
                        {validation.valid ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-xs font-semibold text-on-surface">
                        {rig.nameUk}
                      </h3>
                      <span className="tabular-timecode text-[10px] text-on-surface-variant">
                        {rig.id}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          validation.hasHead
                            ? "bg-success-container text-on-success-container"
                            : "bg-error-container text-error"
                        }`}
                      >
                        head
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          validation.hasEyesBlink
                            ? "bg-success-container text-on-success-container"
                            : "bg-error-container text-error"
                        }`}
                      >
                        eyes_blink
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          validation.hasMouthAll
                            ? "bg-success-container text-on-success-container"
                            : "bg-warning-container text-warning"
                        }`}
                      >
                        {validation.hasMouthAll
                          ? "mouth_A..X"
                          : `-${validation.missingVisemes.join(",")}`}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingRig(rig)}
                    aria-label={`Редагувати персонажа ${rig.nameUk}`}
                    title="Редагувати персонажа"
                    className="absolute top-5 right-14 z-10 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-canvas/85 text-on-surface-variant transition-colors hover:bg-surface-elevated hover:text-primary"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        type: "asset",
                        id: assetId,
                        name: rig.nameUk,
                        kindLabel: "персонажа",
                      })
                    }
                    aria-label={`Видалити персонажа ${rig.nameUk}`}
                    title="Видалити персонажа"
                    className="absolute top-5 right-5 z-10 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-canvas/85 text-on-surface-variant transition-colors hover:bg-error-container hover:text-error"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === "backgrounds" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {library.backgrounds.map((bg) => {
              const isRemoteImg =
                bg.file_path.startsWith("http") || bg.file_path.startsWith("/api/");
              return (
                <div
                  key={bg.id}
                  className="studio-card-specular relative flex flex-col gap-2.5 overflow-hidden rounded-2xl bg-surface p-3"
                >
                  <div className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-xl bg-canvas">
                    {isRemoteImg ? (
                      <>
                        <img
                          src={bg.file_path}
                          alt={bg.name}
                          className="h-full w-full object-cover"
                        />
                        {bg.meta?.ambientTint && (
                          <div
                            className="pointer-events-none absolute inset-0"
                            style={{
                              backgroundColor: bg.meta.ambientTint,
                              opacity: bg.meta.tintOpacity ?? 0.18,
                            }}
                          />
                        )}
                      </>
                    ) : (
                      <ImageIcon className="h-6 w-6 text-primary/70" />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-xs font-semibold text-on-surface">
                      {bg.name}
                    </h3>
                    <span className="tabular-timecode text-[10px] text-on-surface-variant">
                      {bg.meta?.id ?? bg.id.replace(/^bg_/, "")}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        type: "asset",
                        id: bg.id,
                        name: bg.name,
                        kindLabel: "фон",
                      })
                    }
                    aria-label={`Видалити фон ${bg.name}`}
                    title="Видалити фон"
                    className="absolute top-5 right-5 z-10 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-canvas/85 text-on-surface-variant transition-colors hover:bg-error-container hover:text-error"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === "sfx" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {library.sfx.map((s) => (
              <div
                key={s.id}
                className="studio-card-specular flex items-center gap-3 rounded-2xl bg-surface p-3.5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-container text-success">
                  <Volume2 className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-xs font-semibold text-on-surface">
                    {s.name}
                  </h3>
                  <p className="tabular-timecode truncate text-[11px] text-on-surface-variant">
                    {s.file_path}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setPendingDelete({
                      type: "asset",
                      id: s.id,
                      name: s.name,
                      kindLabel: "SFX",
                    })
                  }
                  aria-label={`Видалити SFX ${s.name}`}
                  title="Видалити SFX"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-error-container hover:text-error"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {activeTab === "custom" && (
          <CustomPresetsTab
            presets={library.customPresets}
            onCreateCustomPreset={onCreateCustomPreset}
            onRequestDeletePreset={(preset) =>
              setPendingDelete({
                type: "preset",
                id: preset.id,
                name: preset.name,
                kindLabel: "пресет",
              })
            }
          />
        )}
      </main>

      {activeCharItem && (
        <RigInspectorPanel
          rig={activeCharItem.rig}
          selectedLayerId={selectedLayerId}
          onSelectLayer={setSelectedLayerId}
          onUpdateRig={onUpdateRig}
          onResetPivots={() =>
            onUpdateRig(getDefaultRigById(activeCharItem.rig.id), true)
          }
        />
      )}

      <CreateCharacterDrawer
        key={editingRig?.id ?? "new"}
        open={createCharOpen || Boolean(editingRig)}
        editingRig={editingRig}
        onClose={() => {
          setCreateCharOpen(false);
          setEditingRig(null);
        }}
        onToast={onToast}
        onCreated={(rig) => {
          onUpdateRig(rig, false);
          setSelectedRigId(rig.id);
          void onReloadLibrary();
        }}
      />

      <UploadBackgroundModal
        open={uploadBgOpen}
        onClose={() => setUploadBgOpen(false)}
        onToast={onToast}
        onUploaded={() => {
          void onReloadLibrary();
        }}
      />

      {pendingDelete && (
        <div
          role="presentation"
          onClick={() => {
            if (!deleting) setPendingDelete(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="assets-delete-dialog-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-outline-variant bg-surface p-5 shadow-2xl"
          >
            <h2
              id="assets-delete-dialog-title"
              className="text-sm font-semibold text-on-surface"
            >
              Видалити {pendingDelete.kindLabel}?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-on-surface-variant">
              «{pendingDelete.name}» буде видалено з бібліотеки
              {pendingDelete.type === "asset"
                ? " разом із файлами на диску"
                : ""}
              . Цю дію не можна скасувати.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="rounded-xl bg-surface-elevated px-3.5 py-2 text-xs font-medium text-on-surface transition-colors hover:bg-surface-hover disabled:opacity-50"
              >
                Скасувати
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-error px-3.5 py-2 text-xs font-semibold text-on-error transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? "Видалення…" : "Видалити"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
