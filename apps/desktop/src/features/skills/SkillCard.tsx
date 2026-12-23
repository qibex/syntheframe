import { Pencil, Trash2 } from "lucide-react";
import { SKILL_CATEGORIES, type SkillItem } from "../../lib/skills-api";

export interface SkillCardProps {
  skill: SkillItem;
  onToggle: (skill: SkillItem) => void;
  onEdit: (skill: SkillItem) => void;
  onDelete: (skill: SkillItem) => void;
}

export function SkillCard({ skill, onToggle, onEdit, onDelete }: SkillCardProps) {
  const catMeta =
    SKILL_CATEGORIES.find((c) => c.id === skill.category) ?? SKILL_CATEGORIES[0]!;
  const isEnabled = skill.enabled === 1;

  return (
    <article
      className={`studio-card-specular flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors ${
        isEnabled
          ? "border-outline-variant bg-surface"
          : "border-outline-variant/60 bg-surface/50 opacity-70"
      }`}
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${catMeta.badgeClass}`}
          >
            {catMeta.labelUk}
          </span>

          <button
            type="button"
            role="switch"
            aria-checked={isEnabled}
            onClick={() => onToggle(skill)}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
              isEnabled ? "bg-primary" : "bg-surface-elevated"
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                isEnabled ? "left-4.5" : "left-0.5"
              }`}
            />
          </button>
        </div>

        <div>
          <h2 className="font-display text-sm font-semibold text-on-surface">
            {skill.name}
          </h2>
          <p className="font-mono text-[10px] text-on-surface-variant">
            /{skill.slug}
          </p>
        </div>

        <p className="line-clamp-2 text-xs leading-relaxed text-on-surface-variant">
          {skill.description_uk || "Без опису"}
        </p>
      </div>

      <div className="flex items-center justify-between border-t border-outline-variant/70 pt-2.5">
        <span className="tabular-timecode text-[10px] text-on-surface-variant">
          {skill.instructions_md.split("\n").length} рядків .md
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(skill)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-elevated hover:text-on-surface"
            title="Редагувати"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(skill)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-on-surface-variant hover:bg-error-container hover:text-error"
            title="Видалити"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </article>
  );
}
