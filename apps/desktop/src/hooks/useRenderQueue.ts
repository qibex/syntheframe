import { useCallback, useEffect, useState } from "react";
import {
  cancelRenderJobApi,
  enqueueRenderJobApi,
  fetchRenderQueueSnapshot,
  openRenderFolderApi,
  type RenderJobTtsConfig,
  type RenderQueueSnapshot,
} from "../lib/projects-queue-api";

export function useRenderQueue(
  isQueueScreenVisible: boolean,
  onToast: (msg: string) => void,
  ttsConfig?: RenderJobTtsConfig
) {
  const [snapshot, setSnapshot] = useState<RenderQueueSnapshot>({
    jobs: [],
    telemetry: {
      concurrencyLimit: 1,
      ramRssMb: 0,
      rendersDir: "apps/sidecar/data/renders",
    },
    baseUrl: "http://127.0.0.1:4317",
  });

  const refresh = useCallback(async () => {
    const next = await fetchRenderQueueSnapshot();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const hasActiveJobs = snapshot.jobs.some(
    (j) => j.status === "running" || j.status === "queued"
  );

  useEffect(() => {
    // Полінг активний завжди: навіть у редакторі ловимо новий рендер і показуємо
    // живу візуалізацію створення, а на екрані черги — швидше (750 мс).
    const intervalMs = hasActiveJobs ? 750 : isQueueScreenVisible ? 2500 : 4000;
    const timer = window.setInterval(() => {
      void refresh();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, isQueueScreenVisible, refresh]);

  const enqueueEpisode = useCallback(
    async (episodeId: string) => {
      const job = await enqueueRenderJobApi(episodeId, ttsConfig);
      if (job) {
        await refresh();
        onToast("Епізод поставлено в чергу рендеру MP4 (1 потік)");
        return true;
      }
      onToast("Не вдалося запустити рендер (перевірте Bun Sidecar)");
      return false;
    },
    [refresh, onToast, ttsConfig]
  );

  const cancelJob = useCallback(
    async (jobId: string) => {
      const res = await cancelRenderJobApi(jobId);
      if (res.ok) {
        await refresh();
        onToast("Рендер скасовано");
      } else {
        await refresh();
        onToast(res.error ?? "Не вдалося скасувати рендер");
      }
    },
    [refresh, onToast]
  );

  const openFolder = useCallback(
    async (jobId: string) => {
      const res = await openRenderFolderApi(jobId);
      if (res.ok) {
        onToast(`Папка рендеру: ${res.folderPath ?? snapshot.telemetry.rendersDir}`);
      } else {
        onToast("Не вдалося відкрити папку з результатами");
      }
    },
    [onToast, snapshot.telemetry.rendersDir]
  );

  const activeCount = snapshot.jobs.filter(
    (j) => j.status === "running" || j.status === "queued"
  ).length;

  return {
    jobs: snapshot.jobs,
    telemetry: snapshot.telemetry,
    baseUrl: snapshot.baseUrl,
    activeCount,
    refresh,
    enqueueEpisode,
    cancelJob,
    openFolder,
  };
}
