import {
  CheckCircle2,
  Cpu,
  Download,
  Film,
  FolderOpen,
  Loader2,
  XCircle,
} from "lucide-react";
import type { RenderJobItem } from "../../lib/projects-queue-api";
import { getStepLabelUk } from "./RenderPipelineSteps";

export interface RenderVideoPreviewCardProps {
  job: RenderJobItem;
  baseUrl: string;
  ramRssMb: number;
  onOpenFolder: (jobId: string) => void;
}

export function RenderVideoPreviewCard({
  job,
  baseUrl,
  ramRssMb,
  onOpenFolder,
}: RenderVideoPreviewCardProps) {
  const videoUrl = `${baseUrl}/api/render-jobs/${encodeURIComponent(job.id)}/video.mp4`;
  const logLines = (job.logs_text || "").trim().split("\n").filter(Boolean);
  const latestLogLine = logLines[logLines.length - 1] ?? "Очікування воркера...";

  return (
    <aside className="studio-card-specular flex flex-col items-center gap-3 rounded-2xl border border-outline-variant bg-surface p-4">
      <div className="flex w-full items-center justify-between text-xs">
        <span className="font-semibold text-on-surface">
          {job.status === "completed" ? "Готове відео MP4" : "Живий монітор рендеру"}
        </span>
        <span className="tabular-timecode text-[10px] text-on-surface-variant">
          9:16 · 1080×1920
        </span>
      </div>

      {/* Вертикальне 9:16 вікно перегляду або живого статусу */}
      <div className="relative flex aspect-[9/16] w-full max-w-[230px] items-center justify-center overflow-hidden rounded-2xl border border-outline-variant bg-canvas">
        {job.status === "completed" ? (
          <video
            key={job.id}
            src={videoUrl}
            controls
            playsInline
            className="h-full w-full bg-black object-contain"
          />
        ) : job.status === "failed" || job.status === "cancelled" ? (
          <div className="flex flex-col items-center gap-2 px-4 text-center">
            <XCircle
              className={`h-9 w-9 ${job.status === "failed" ? "text-error" : "text-outline"}`}
            />
            <p
              className={`text-xs font-semibold ${job.status === "failed" ? "text-error" : "text-on-surface-variant"}`}
            >
              {job.status === "failed" ? "Рендер зупинено" : "Рендер скасовано"}
            </p>
            <p className="line-clamp-4 text-[11px] text-on-surface-variant">
              {job.error_text || latestLogLine}
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 px-4 text-center">
            <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-primary-container/60 ring-2 ring-primary/40">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <span className="tabular-timecode absolute text-[11px] font-bold text-on-surface">
                {job.progress}%
              </span>
            </div>
            <div>
              <p className="text-xs font-semibold text-on-surface">
                {getStepLabelUk(job.step)}
              </p>
              <p className="mt-1 line-clamp-3 font-mono text-[10px] text-on-surface-variant">
                {latestLogLine}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Телеметрія RAM */}
      <div className="flex w-full items-center justify-between rounded-xl bg-canvas px-3 py-2 text-[11px] text-on-surface-variant">
        <span className="inline-flex items-center gap-1.5">
          <Cpu className="h-3.5 w-3.5 text-success" />
          Sidecar RAM
        </span>
        <span className="tabular-timecode font-medium text-on-surface">
          {ramRssMb > 0 ? `${ramRssMb} МБ` : "< 150 МБ"} / 8 ГБ
        </span>
      </div>

      {/* Кнопки дій */}
      {job.status === "completed" ? (
        <div className="flex w-full flex-col gap-2">
          <button
            type="button"
            onClick={() => onOpenFolder(job.id)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-success-container px-3 py-2 text-xs font-semibold text-on-success-container ring-1 ring-success/35 hover:opacity-90"
          >
            <FolderOpen className="h-3.5 w-3.5 text-success" />
            <span>Відкрити папку з MP4</span>
          </button>
          <a
            href={videoUrl}
            download={`${job.episode_id}.mp4`}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-on-primary hover:bg-secondary"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Завантажити MP4</span>
          </a>
        </div>
      ) : (
        <div className="inline-flex items-center gap-1.5 text-[11px] text-on-surface-variant">
          {job.status === "running" ? (
            <>
              <Film className="h-3.5 w-3.5 text-primary" />
              <span>Відео з&apos;явиться тут автоматично</span>
            </>
          ) : job.status === "cancelled" ? (
            <>
              <XCircle className="h-3.5 w-3.5 text-outline" />
              <span>Завдання скасовано</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-outline" />
              <span>Очікує 1 потоку рендеру</span>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
