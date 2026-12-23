import { useCallback, useEffect, useMemo, useState } from "react";
import { validateCharacterRig, type CharacterRig } from "@syntheframe/dsl";
import {
  buildFallbackAssetsPayload,
  createCustomPresetApi,
  deleteAssetApi,
  deleteCustomPresetApi,
  fetchAssetsLibrary,
  saveCharacterRig,
  type AssetsLibraryPayload,
} from "../lib/assets-api";

export function useAssetsLibrary(showToast: (msg: string) => void) {
  const [library, setLibrary] = useState<AssetsLibraryPayload>(() =>
    buildFallbackAssetsPayload()
  );

  const reload = useCallback(async () => {
    const data = await fetchAssetsLibrary();
    setLibrary(data);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const rigsById = useMemo(() => {
    const map: Record<string, CharacterRig> = {};
    for (const item of library.characters) {
      map[item.rig.id] = item.rig;
    }
    return map;
  }, [library.characters]);

  const updateRig = useCallback(
    (nextRig: CharacterRig, commit = false) => {
      const validation = validateCharacterRig(nextRig);
      setLibrary((prev) => ({
        ...prev,
        characters: prev.characters.map((c) =>
          c.rig.id === nextRig.id ? { ...c, rig: nextRig, validation } : c
        ),
      }));

      if (commit) {
        void saveCharacterRig(nextRig).then((res) => {
          showToast(
            res.ok
              ? `Збережено ${nextRig.fileName} у SQLite`
              : `Півоти оновлено локально (${nextRig.nameUk})`
          );
        });
      }
    },
    [showToast]
  );

  const createCustomPreset = useCallback(
    async (input: {
      name: string;
      descriptionUk: string;
      fallbackAction: string;
    }) => {
      const ok = await createCustomPresetApi(input);
      if (ok) {
        await reload();
        showToast(`Пресет «${input.name}» збережено в SQLite`);
      } else {
        setLibrary((prev) => ({
          ...prev,
          customPresets: [
            {
              id: `preset_${Date.now().toString(36)}`,
              name: input.name,
              description_uk: input.descriptionUk,
              gsapConfig: { y: -12, rotation: 5, duration: 0.25, yoyo: true, repeat: 1 },
              fallback_action: input.fallbackAction,
            },
            ...prev.customPresets,
          ],
        }));
        showToast(`Пресет «${input.name}» додано локально`);
      }
    },
    [reload, showToast]
  );

  const deleteAsset = useCallback(
    async (assetId: string, name?: string) => {
      const res = await deleteAssetApi(assetId);
      if (!res.ok) {
        showToast(
          `Не вдалося видалити${name ? ` «${name}»` : " ассет"}: ${
            res.error ?? "помилка"
          }`
        );
        return false;
      }
      setLibrary((prev) => ({
        ...prev,
        characters: prev.characters.filter((c) => c.assetId !== assetId),
        backgrounds: prev.backgrounds.filter((b) => b.id !== assetId),
        sfx: prev.sfx.filter((s) => s.id !== assetId),
      }));
      showToast(name ? `Видалено «${name}»` : "Ассет видалено");
      return true;
    },
    [showToast]
  );

  const deleteCustomPreset = useCallback(
    async (presetId: string, name?: string) => {
      const res = await deleteCustomPresetApi(presetId);
      if (!res.ok) {
        showToast(
          `Не вдалося видалити пресет${name ? ` «${name}»` : ""}: ${
            res.error ?? "помилка"
          }`
        );
        return false;
      }
      setLibrary((prev) => ({
        ...prev,
        customPresets: prev.customPresets.filter((p) => p.id !== presetId),
      }));
      showToast(name ? `Видалено пресет «${name}»` : "Пресет видалено");
      return true;
    },
    [showToast]
  );

  return {
    library,
    rigsById,
    reload,
    updateRig,
    createCustomPreset,
    deleteAsset,
    deleteCustomPreset,
  };
}
