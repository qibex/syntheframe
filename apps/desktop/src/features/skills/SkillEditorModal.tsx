import { useEffect, useRef, useState } from "react";
import { slugifyLatinId } from "@syntheframe/dsl";
import { Upload, X } from "lucide-react";
import {
  SKILL_CATEGORIES,
  type SkillCategory,
  type SkillInput,
  type SkillItem,
} from "../../lib/skills-api";

export interface SkillEditorModalProps {
  open: boolean;
  editingSkill: SkillItem | null;
  onClose: () => void;
  onSave: (input: SkillInput, editingId?: string) => Promise<void>;
  onToast: (msg: string) => void;
}

export function SkillEditorModal({
  open,
  editingSkill,
  onClose,
  onSave,
  onToast,
}: SkillEditorModalProps) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState<SkillCategory>("animation");
  const [descriptionUk, setDescriptionUk] = useState("");
  const [instructionsMd, setInstructionsMd] = useState("");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingSkill) {
      setName(editingSkill.name);
      setSlug(editingSkill.slug);
      setCategory(editingSkill.category);
      setDescriptionUk(editingSkill.description_uk);
      setInstructionsMd(editingSkill.instructions_md);
    } else {
      setName("");
      setSlug("");
      setCategory("animation");
      setDescriptionUk("");
      setInstructionsMd("# Назва скілу\n\n- Правило 1\n- Правило 2\n");
    }
  }, [open, editingSkill]);

  if (!open) return null;

  const autoSlug = slug.trim() || slugifyLatinId(name || "new-skill", "skill");

  async function handleImportMarkdown(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setInstructionsMd(text);
    const titleMatch = text.match(/^#\s+(.+)$/m);
    if (!name.trim()) {
      setName(
        titleMatch?.[1]?.trim() ?? file.name.replace(/\.md$/i, "").replace(/[-_]/g, " ")
      );
    }
    const fmDesc = text.match(/^description:\s*(.+)$/m);
    if (!descriptionUk.trim() && fmDesc?.[1]) {
      setDescriptionUk(fmDesc[1].trim());
    }
    onToast(`Імпортовано ${file.name}`);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      onToast("Вкажіть назву скілу");
      return;
    }
    setSaving(true);
    await onSave(
      {
        name: name.trim(),
        slug: autoSlug,
        category,
        description_uk: descriptionUk.trim(),
        instructions_md: instructionsMd.trim(),
        enabled: editingSkill ? editingSkill.enabled === 1 : true,
      },
      editingSkill?.id
    );
    setSaving(false);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingSkill ? "Редагувати скіл" : "Новий скіл"}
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
              {editingSkill ? "Редагувати скіл" : "Новий скіл"}
            </h2>
            <p className="text-xs text-on-surface-variant">
              Правила та інструкції (SKILL.md) для генерації сценарію, анімації й озвучки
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

        <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs sm:col-span-2">
              <span className="text-on-surface-variant">Назва скілу</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="напр. Кінематографічне світло"
                className="select-text rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">Категорія</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SkillCategory)}
                className="rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              >
                {SKILL_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.labelUk}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">Системний slug</span>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder={autoSlug}
                className="select-text rounded-xl border border-outline-variant bg-surface px-3 py-2 font-mono text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-on-surface-variant">Короткий опис</span>
              <input
                type="text"
                value={descriptionUk}
                onChange={(e) => setDescriptionUk(e.target.value)}
                placeholder="Що саме покращує цей скіл?"
                className="select-text rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-on-surface-variant">
                Інструкції скілу (Markdown / SKILL.md)
              </span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-surface-hover"
              >
                <Upload className="h-3 w-3" />
                Імпорт .md
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".md,.markdown,.txt"
                className="hidden"
                onChange={(e) => void handleImportMarkdown(e.target.files?.[0])}
              />
            </div>

            <textarea
              rows={9}
              value={instructionsMd}
              onChange={(e) => setInstructionsMd(e.target.value)}
              className="select-text w-full rounded-xl border border-outline-variant bg-surface p-3 font-mono text-xs leading-relaxed text-on-surface focus:border-primary focus:outline-none"
              placeholder="# Інструкції скілу..."
            />
          </div>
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
              : editingSkill
                ? "Зберегти зміни"
                : "Додати скіл"}
          </button>
        </footer>
      </form>
    </div>
  );
}
