import {
  FilePenLine,
  FolderOpen,
  Layers,
  Settings,
  Shapes,
  Sparkles,
} from "lucide-react";

export type StudioNavSection = "projects" | "editor" | "assets" | "skills" | "queue";

export interface StudioSidebarProps {
  activeSection: StudioNavSection;
  queuedJobsCount: number;
  onSelectSection: (section: StudioNavSection) => void;
  onOpenSettings: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  id: StudioNavSection;
  labelUk: string;
  Icon: typeof FolderOpen;
}> = [
  { id: "projects", labelUk: "Проєкти", Icon: FolderOpen },
  { id: "editor", labelUk: "Редактор", Icon: FilePenLine },
  { id: "assets", labelUk: "Асети", Icon: Shapes },
  { id: "skills", labelUk: "Скіли", Icon: Sparkles },
  { id: "queue", labelUk: "Черга", Icon: Layers },
];

export function StudioSidebar({
  activeSection,
  queuedJobsCount,
  onSelectSection,
  onOpenSettings,
}: StudioSidebarProps) {
  return (
    <aside
      aria-label="Навігація студії"
      className="studio-glass flex w-16 shrink-0 flex-col items-center justify-between border-r border-outline-variant py-3 xl:w-18"
    >
      <nav className="flex w-full flex-col items-center gap-1 px-1.5">
        {NAV_ITEMS.map(({ id, labelUk, Icon }) => {
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => onSelectSection(id)}
              className={`relative flex w-full flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isActive
                  ? "bg-surface-elevated text-primary ring-1 ring-white/6"
                  : "text-on-surface-variant hover:bg-surface hover:text-on-surface"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{labelUk}</span>

              {id === "queue" && queuedJobsCount > 0 && (
                <span
                  aria-label={`${queuedJobsCount} завдання у черзі`}
                  className="tabular-timecode absolute top-1 right-1.5 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary-container px-1 text-[10px] font-semibold text-on-primary-container"
                >
                  {queuedJobsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="w-full px-1.5">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-on-surface-variant transition-colors duration-150 hover:bg-surface hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Settings className="h-4 w-4" />
          <span className="truncate max-w-full px-0.5">Налашт.</span>
        </button>
      </div>
    </aside>
  );
}
