import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileText, Plus, Search, Sparkles, Upload } from "lucide-react";
import {
  SKILL_CATEGORIES,
  createSkillApi,
  deleteSkillApi,
  fetchSkillsApi,
  updateSkillApi,
  type SkillCategory,
  type SkillInput,
  type SkillItem,
} from "../../lib/skills-api";
import { SkillCard } from "./SkillCard";
import { SkillEditorModal } from "./SkillEditorModal";

export interface SkillsScreenProps {
  onToast: (msg: string) => void;
}

export function SkillsScreen({ onToast }: SkillsScreenProps) {
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<SkillCategory | "all">(
    "all"
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<SkillItem | null>(null);
  const quickImportRef = useRef<HTMLInputElement | null>(null);

  const loadSkills = useCallback(async () => {
    const res = await fetchSkillsApi();
    setSkills(res.skills);
  }, []);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter((s) => {
      if (activeCategory !== "all" && s.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.description_uk.toLowerCase().includes(q)
      );
    });
  }, [skills, query, activeCategory]);

  async function handleSave(input: SkillInput, editingId?: string) {
    if (editingId) {
      const res = await updateSkillApi(editingId, input);
      if (res.ok && res.skill) {
        setSkills((prev) =>
          prev.map((item) => (item.id === editingId ? res.skill! : item))
        );
        onToast(`Скіл «${res.skill.name}» оновлено`);
      } else {
        setSkills((prev) =>
          prev.map((item) =>
            item.id === editingId
              ? { ...item, ...input, enabled: input.enabled ? 1 : 0 }
              : item
          )
        );
        onToast("Зміни збережено локально (sidecar офлайн)");
      }
      return;
    }

    const res = await createSkillApi(input);
    if (res.ok && res.skill) {
      setSkills((prev) => [res.skill!, ...prev]);
      onToast(`Додано скіл «${res.skill.name}»`);
    } else {
      const localItem: SkillItem = {
        id: `skill_local_${Date.now().toString(36)}`,
        name: input.name,
        slug: input.slug ?? `skill-${Date.now()}`,
        category: input.category,
        description_uk: input.description_uk,
        instructions_md: input.instructions_md,
        enabled: 1,
      };
      setSkills((prev) => [localItem, ...prev]);
      onToast("Скіл додано локально (sidecar офлайн)");
    }
  }

  async function handleToggle(skill: SkillItem) {
    const nextEnabled = skill.enabled === 1 ? 0 : 1;
    setSkills((prev) =>
      prev.map((s) => (s.id === skill.id ? { ...s, enabled: nextEnabled } : s))
    );
    await updateSkillApi(skill.id, { enabled: nextEnabled === 1 });
    onToast(
      nextEnabled === 1
        ? `Активовано «${skill.name}»`
        : `Вимкнено «${skill.name}»`
    );
  }

  async function handleDelete(skill: SkillItem) {
    setSkills((prev) => prev.filter((s) => s.id !== skill.id));
    await deleteSkillApi(skill.id);
    onToast(`Видалено скіл «${skill.name}»`);
  }

  async function handleQuickImport(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    const titleMatch = text.match(/^#\s+(.+)$/m);
    const name =
      titleMatch?.[1]?.trim() ??
      file.name.replace(/\.md$/i, "").replace(/[-_]/g, " ");
    const fmDesc = text.match(/^description:\s*(.+)$/m);
    await handleSave({
      name,
      category: "pipeline",
      description_uk: fmDesc?.[1]?.trim() ?? `Імпортовано з ${file.name}`,
      instructions_md: text,
      enabled: true,
    });
  }

  const activeCount = skills.filter((s) => s.enabled === 1).length;

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto bg-canvas px-6 py-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-lg font-semibold text-on-surface">
            <Sparkles className="h-5 w-5 text-custom-fg" />
            <span>Скіли студії</span>
            <span className="tabular-timecode rounded-full bg-surface-elevated px-2 py-0.5 text-[11px] font-medium text-on-surface-variant">
              {activeCount} / {skills.length} активних
            </span>
          </h1>
          <p className="mt-0.5 text-xs text-on-surface-variant">
            Додавай власні правила, стилі анімації, камери та озвучки у форматі SKILL.md
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => quickImportRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-surface-elevated px-3.5 py-2 text-xs font-medium text-on-surface hover:bg-surface-hover"
          >
            <Upload className="h-3.5 w-3.5 text-primary" />
            <span>Імпорт .md</span>
          </button>
          <input
            ref={quickImportRef}
            type="file"
            accept=".md,.markdown,.txt"
            className="hidden"
            onChange={(e) => void handleQuickImport(e.target.files?.[0])}
          />

          <button
            type="button"
            onClick={() => {
              setEditingSkill(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-on-primary hover:bg-secondary"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Новий скіл</span>
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              activeCategory === "all"
                ? "bg-primary-container text-on-primary-container"
                : "bg-surface text-on-surface-variant hover:text-on-surface"
            }`}
          >
            Усі ({skills.length})
          </button>
          {SKILL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeCategory === cat.id
                  ? "bg-primary-container text-on-primary-container"
                  : "bg-surface text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {cat.labelUk}
            </button>
          ))}
        </div>

        <label className="relative flex w-full max-w-xs items-center">
          <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-on-surface-variant" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Пошук скілів..."
            className="select-text w-full rounded-xl border border-outline-variant bg-surface py-1.5 pr-3 pl-8 text-xs text-on-surface focus:border-primary focus:outline-none"
          />
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-outline bg-surface py-14 text-center">
          <FileText className="h-8 w-8 text-on-surface-variant/60" />
          <p className="text-sm font-medium text-on-surface">Скілів не знайдено</p>
          <p className="text-xs text-on-surface-variant">
            Створіть перший скіл або імпортуйте файл SKILL.md
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              onToggle={(s) => void handleToggle(s)}
              onEdit={(s) => {
                setEditingSkill(s);
                setModalOpen(true);
              }}
              onDelete={(s) => void handleDelete(s)}
            />
          ))}
        </div>
      )}

      <SkillEditorModal
        open={modalOpen}
        editingSkill={editingSkill}
        onClose={() => setModalOpen(false)}
        onSave={handleSave}
        onToast={onToast}
      />
    </main>
  );
}
