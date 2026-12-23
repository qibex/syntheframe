import { useEffect, useState } from "react";
import {
  Coins,
  FilePenLine,
  Film,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  createNewEpisodeApi,
  deleteEpisodeApi,
  fetchEpisodesList,
  fetchProjectsList,
  type EpisodeStatusCode,
  type EpisodeSummaryItem,
  type StudioProjectItem,
} from "../../lib/projects-queue-api";
import { formatTimecode, pluralizeBeatsUk } from "../../lib/timeline-mock";

export interface ProjectsScreenProps {
  activeEpisodeId: string;
  onOpenEpisodeInEditor: (episodeId: string) => void;
  onEnqueueEpisodeRender: (episodeId: string) => void;
  onToast: (msg: string) => void;
}

const STATUS_META: Record<
  EpisodeStatusCode,
  { labelUk: string; badgeClass: string; dotClass: string }
> = {
  draft: {
    labelUk: "Чернетка",
    badgeClass: "bg-warning-container text-warning",
    dotClass: "bg-warning",
  },
  voiced: {
    labelUk: "Озвучено",
    badgeClass: "bg-emotion-shock-bg text-emotion-shock",
    dotClass: "bg-emotion-shock",
  },
  rendering: {
    labelUk: "Рендер",
    badgeClass: "bg-primary-container text-on-primary-container",
    dotClass: "bg-primary animate-pulse",
  },
  ready: {
    labelUk: "Готово",
    badgeClass: "bg-success-container text-on-success-container",
    dotClass: "bg-success",
  },
  failed: {
    labelUk: "Помилка",
    badgeClass: "bg-error-container text-error",
    dotClass: "bg-error",
  },
};

export function ProjectsScreen({
  activeEpisodeId,
  onOpenEpisodeInEditor,
  onEnqueueEpisodeRender,
  onToast,
}: ProjectsScreenProps) {
  const [episodes, setEpisodes] = useState<EpisodeSummaryItem[]>([]);
  const [project, setProject] = useState<StudioProjectItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);

  async function reloadEpisodes() {
    const [list, projects] = await Promise.all([
      fetchEpisodesList(),
      fetchProjectsList(),
    ]);
    setEpisodes(list);
    if (projects[0]) setProject(projects[0]);
  }

  async function handleDeleteEpisode(ep: EpisodeSummaryItem) {
    if (episodes.length <= 1) {
      onToast("Неможливо видалити єдиний епізод у студії");
      return;
    }
    setDeletingId(ep.id);
    const res = await deleteEpisodeApi(ep.id);
    setDeletingId(null);
    if (res.ok) {
      const remaining = episodes.filter((item) => item.id !== ep.id);
      setEpisodes(remaining);
      onToast(`Видалено епізод «${ep.title}»`);
      if (ep.id === activeEpisodeId && remaining[0]) {
        onOpenEpisodeInEditor(remaining[0].id);
      }
    } else {
      onToast(res.error ?? "Не вдалося видалити епізод");
    }
  }

  useEffect(() => {
    void reloadEpisodes();
  }, []);

  async function handleCreateEpisode(e?: React.FormEvent) {
    e?.preventDefault();
    setCreating(true);
    const created = await createNewEpisodeApi(newTitle.trim() || undefined);
    setCreating(false);
    if (created) {
      setNewTitle("");
      setShowCreateForm(false);
      await reloadEpisodes();
      onToast(`Створено «${created.title}» у SQLite`);
      onOpenEpisodeInEditor(created.id);
    } else {
      onToast("Не вдалося створити епізод (перевірте Bun Sidecar)");
    }
  }

  const totalTokens = episodes.reduce(
    (acc, ep) => acc + (ep.estimated_tokens || 0),
    0
  );

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-canvas px-6 py-6">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        {/* Шапка дашборду Проєкти */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-xl font-semibold text-on-background">
              Епізоди серіалу
            </h2>
            <span className="rounded-full bg-surface px-3 py-1 text-xs font-medium text-on-surface-variant ring-1 ring-white/5">
              {project ? `${project.title} · 9:16` : "Студія SyntheFrame · 9:16"}
            </span>
            <span className="tabular-timecode inline-flex items-center gap-1.5 rounded-full bg-surface-elevated px-3 py-1 text-xs text-on-surface-variant">
              <Coins className="h-3.5 w-3.5 text-primary" />
              Усього ~{totalTokens} токенів LLM
            </span>
          </div>

          <button
            type="button"
            disabled={creating}
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-secondary disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>+ Новий епізод</span>
          </button>
        </div>

        {/* Швидка форма створення нового епізоду */}
        {showCreateForm && (
          <form
            onSubmit={(e) => void handleCreateEpisode(e)}
            className="studio-card-specular flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-surface p-4"
          >
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Назва нової серії (напр. Еп. 15 — Забіг дахами)"
              className="min-w-60 flex-1 select-text rounded-xl border border-outline-variant bg-canvas px-3.5 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-secondary"
            >
              {creating ? "Створення..." : "Створити та відкрити"}
            </button>
          </form>
        )}

        {/* Таблиця епізодів */}
        <section
          aria-label="Список серій"
          className="studio-card-specular overflow-hidden rounded-2xl border border-outline-variant bg-surface"
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant text-xs text-on-surface-variant">
                  <th className="py-3 pr-4 pl-5 font-medium">Епізод</th>
                  <th className="px-4 py-3 font-medium">Тривалість</th>
                  <th className="px-4 py-3 font-medium">Статус</th>
                  <th className="px-4 py-3 font-medium">Оцінка токенів</th>
                  <th className="py-3 pr-5 pl-4 text-right font-medium">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {episodes.map((ep) => {
                  const meta = STATUS_META[ep.status] ?? STATUS_META.draft;
                  const linesCount =
                    ep.dsl.scenes && ep.dsl.scenes.length > 0
                      ? ep.dsl.scenes.reduce((a, s) => a + s.lines.length, 0)
                      : ep.dsl.lines.length;
                  const isCurrent = ep.id === activeEpisodeId;
                  const costUsd = Math.max(0.01, (ep.estimated_tokens / 1000) * 0.015);

                  return (
                    <tr
                      key={ep.id}
                      className={`transition-colors hover:bg-surface-elevated/80 ${
                        isCurrent ? "bg-surface-elevated/45" : ""
                      }`}
                    >
                      <td className="py-3.5 pr-4 pl-5">
                        <div className="flex items-center gap-3">
                          <div className="flex aspect-[9/16] w-8 shrink-0 items-center justify-center rounded-lg border border-outline-variant bg-canvas text-primary">
                            <Sparkles className="h-3.5 w-3.5" />
                          </div>
                          <div className="flex min-w-0 flex-col">
                            <span className="truncate font-semibold text-on-surface">
                              {ep.title}
                            </span>
                            <span className="truncate text-xs text-on-surface-variant">
                              {pluralizeBeatsUk(linesCount)} · фон: {ep.dsl.bg}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="tabular-timecode text-xs text-on-surface">
                          {formatTimecode(ep.duration_sec || 12)}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.labelUk}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="tabular-timecode rounded-full bg-surface-elevated px-2.5 py-1 text-xs text-on-surface-variant">
                          ~{ep.estimated_tokens} ток · ${costUsd.toFixed(2)}
                        </span>
                      </td>

                      <td className="py-3.5 pr-5 pl-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenEpisodeInEditor(ep.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-surface-elevated px-3 py-1.5 text-xs font-medium text-on-surface transition-colors hover:bg-surface-hover"
                          >
                            <FilePenLine className="h-3.5 w-3.5 text-primary" />
                            <span>Редактор</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onEnqueueEpisodeRender(ep.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-primary/15 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-on-primary"
                          >
                            <Film className="h-3.5 w-3.5" />
                            <span>Рендер MP4</span>
                          </button>

                          {episodes.length > 1 && (
                            <button
                              type="button"
                              disabled={deletingId === ep.id}
                              aria-label={`Видалити епізод ${ep.title}`}
                              title="Видалити епізод"
                              onClick={() => void handleDeleteEpisode(ep)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-surface-elevated text-on-surface-variant transition-colors hover:bg-error-container hover:text-error disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
