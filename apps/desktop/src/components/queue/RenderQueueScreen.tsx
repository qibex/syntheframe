import { useEffect, useState } from "react";
import { Film, FolderOpen, Play, XCircle } from "lucide-react";
import type { RenderJobItem } from "../../lib/projects-queue-api";
import { RenderPipelineSteps } from "./RenderPipelineSteps";
import { RenderVideoPreviewCard } from "./RenderVideoPreviewCard";

export interface RenderQueueScreenProps {
  jobs: RenderJobItem[];
  baseUrl: string;
  ramRssMb: number;
  currentEpisodeId: string;
  currentEpisodeTitle: string;
  onEnqueueCurrent: () => void;
  onCancelJob: (jobId: string) => void;
  onOpenFolder: (jobId: string) => void;
}

export function RenderQueueScreen({
  jobs,
  baseUrl,
  ramRssMb,
  currentEpisodeTitle,
  onEnqueueCurrent,
  onCancelJob,
  onOpenFolder,
}: RenderQueueScreenProps) {
  const [logsOpen, setLogsOpen] = useState(true);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  const activeJob =
    jobs.find((j) => j.status === "running" || j.status === "queued") ?? null;
  const activeJobId = activeJob?.id ?? null;
  const newestJobId = jobs[0]?.id ?? null;

  useEffect(() => {
    if (activeJobId) {
      setSelectedJobId(activeJobId);
      return;
    }
    setSelectedJobId((prev) =>
      prev && jobs.some((j) => j.id === prev) ? prev : newestJobId
    );
  }, [activeJobId, newestJobId, jobs]);

  const inspectedJob =
    (activeJobId ? jobs.find((j) => j.id === activeJobId) : null) ??
    jobs.find((j) => j.id === selectedJobId) ??
    jobs[0] ??
    null;
  const otherJobs = inspectedJob
    ? jobs.filter((j) => j.id !== inspectedJob.id)
    : [];
  const runningCount = jobs.filter((j) => j.status === "running").length;
  const queuedCount = jobs.filter((j) => j.status === "queued").length;

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-canvas px-5 py-5">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        {/* Шапка Черги рендеру */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="font-display text-xl font-semibold text-on-background">
              Виробництво відео (Черга рендеру)
            </h2>
            <span className="tabular-timecode text-xs text-on-surface-variant">
              {runningCount} активне · {queuedCount} у черзі (ліміт: 1 потік)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-timecode rounded-xl border border-outline-variant bg-surface px-3 py-1.5 text-xs text-on-surface">
              9:16 1080×1920 24fps · -14 LUFS · VA-API
            </span>
            <button
              type="button"
              onClick={onEnqueueCurrent}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary transition-colors hover:bg-secondary"
            >
              <Film className="h-3.5 w-3.5" />
              <span>Рендер «{currentEpisodeTitle}»</span>
            </button>
          </div>
        </header>

        {/* Живий 2-колонковий монітор створення відео */}
        {inspectedJob ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            <section
              aria-label="Етапи створення відео"
              className="studio-card-specular flex flex-col gap-4 rounded-2xl border border-outline-variant bg-surface p-5"
            >
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-on-surface">
                      {inspectedJob.episode_title}
                    </h3>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        inspectedJob.status === "completed"
                          ? "bg-success-container text-on-success-container"
                          : inspectedJob.status === "failed"
                            ? "bg-error-container text-error"
                            : inspectedJob.status === "cancelled"
                              ? "bg-surface-elevated text-on-surface-variant"
                              : "bg-primary-container text-on-primary-container"
                      }`}
                    >
                      {inspectedJob.status === "running" && "Рендеринг"}
                      {inspectedJob.status === "queued" && "У черзі"}
                      {inspectedJob.status === "completed" && "Готово"}
                      {inspectedJob.status === "failed" && "Помилка"}
                      {inspectedJob.status === "cancelled" && "Скасовано"}
                    </span>
                  </div>
                  <span className="tabular-timecode text-[11px] text-on-surface-variant">
                    ID: {inspectedJob.id} · Конвеєр: TTS → Whisper → Rhubarb → HyperFrames → FFmpeg
                  </span>
                </div>
                {(inspectedJob.status === "running" ||
                  inspectedJob.status === "queued") && (
                  <button
                    type="button"
                    onClick={() => onCancelJob(inspectedJob.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-error/40 bg-error-container/50 px-3 py-1.5 text-xs font-semibold text-error transition-colors hover:bg-error-container"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Скасувати рендер</span>
                  </button>
                )}
              </header>

              <RenderPipelineSteps
                job={inspectedJob}
                logsOpen={logsOpen}
                onToggleLogs={() => setLogsOpen((v) => !v)}
              />
            </section>

            <RenderVideoPreviewCard
              job={inspectedJob}
              baseUrl={baseUrl}
              ramRssMb={ramRssMb}
              onOpenFolder={onOpenFolder}
            />
          </div>
        ) : (
          <div className="studio-card-specular flex flex-col items-center gap-3 rounded-2xl border border-outline-variant bg-surface p-8 text-center">
            <Film className="h-8 w-8 text-primary" />
            <p className="text-sm font-medium text-on-surface">
              Черга рендеру порожня
            </p>
            <p className="max-w-md text-xs text-on-surface-variant">
              Натисніть «Рендер MP4» у верхній панелі, щоб у реальному часі бачити всі 5 етапів створення відео та одразу переглянути готовий MP4 у студії.
            </p>
          </div>
        )}

        {/* Історія та інші завдання (клік відкриває відео й логи вище) */}
        {otherJobs.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold text-on-surface">
              Інші завдання ({otherJobs.length})
            </h3>
            <div className="studio-card-specular divide-y divide-outline-variant overflow-hidden rounded-2xl border border-outline-variant bg-surface">
              {otherJobs.map((job) => (
                <div
                  key={job.id}
                  onClick={() => setSelectedJobId(job.id)}
                  className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-surface-elevated"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-semibold text-on-surface">
                      {job.episode_title}
                    </span>
                    <span className="tabular-timecode text-[11px] text-on-surface-variant">
                      {job.id} · Крок: {job.step} ({job.progress}%)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {job.status === "completed" && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedJobId(job.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-primary-container px-2.5 py-1 text-xs font-medium text-on-primary-container"
                        >
                          <Play className="h-3 w-3" />
                          <span>Дивитись</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenFolder(job.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-surface-elevated px-2.5 py-1 text-xs text-on-surface hover:bg-surface-hover"
                        >
                          <FolderOpen className="h-3.5 w-3.5 text-success" />
                          <span>Папка</span>
                        </button>
                      </>
                    )}
                    {(job.status === "queued" || job.status === "running") && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCancelJob(job.id);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-error/40 bg-error-container/40 px-2.5 py-1 text-xs font-medium text-error hover:bg-error-container"
                      >
                        <XCircle className="h-3 w-3" />
                        <span>Скасувати</span>
                      </button>
                    )}
                    <span className="tabular-timecode rounded-full bg-surface-elevated px-2.5 py-0.5 text-[11px] text-on-surface-variant">
                      {job.status === "queued" && "У черзі"}
                      {job.status === "completed" && "Готово"}
                      {job.status === "failed" && "Помилка"}
                      {job.status === "running" && "Рендеринг"}
                      {job.status === "cancelled" && "Скасовано"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
