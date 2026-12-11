"use client";

import { CircleCheck, Trash2 } from "lucide-react";

import type { ProjectSummary } from "@/application/code-projects/derived";
import { FEATURE_VISUAL, domainColor, domainTint } from "@/components/list-type-visual";
import { ListRow, type RowSwipeAction } from "@/components/rows/ListRow";
import { t } from "@/i18n";
import { projectHref, projectRowMeta } from "./code-projects-format";

const CODE = FEATURE_VISUAL.code;

/** The `FolderCode` tile in the code colour (list rows, Aujourd'hui, links). */
export function ProjectIconTile({ size = "md" }: { size?: "sm" | "md" }) {
  const Icon = CODE.icon;
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-[10px] ${
        size === "sm" ? "size-9" : "size-10"
      }`}
      style={{ backgroundColor: domainTint("code"), color: domainColor("code") }}
    >
      <Icon className="size-5" strokeWidth={1.8} />
    </span>
  );
}

export type ProjectRowProps = {
  summary: ProjectSummary;
  today: string;
  /** Swipe right: « Avancé aujourd'hui », or « Déjà noté aujourd'hui » (nothing written). */
  onRecordToday: () => Promise<unknown>;
  /** Swipe left: « Supprimer » (with its undo toast). */
  onDelete?: () => Promise<unknown>;
  /** Long-press and the focus-revealed « Actions » button. */
  onActions?: () => void;
};

/** One project in « Projets » (020 ui-routes): tile, name, last progress, « Aujourd'hui ». */
export function ProjectRow({
  summary,
  today,
  onRecordToday,
  onDelete,
  onActions,
}: ProjectRowProps) {
  const { project, recordedToday } = summary;
  const swipeRight: RowSwipeAction = {
    label: recordedToday ? t("codeProjects.row.alreadyToday") : t("codeProjects.action.today"),
    icon: <CircleCheck className="size-5" strokeWidth={2} aria-hidden />,
    onCommit: onRecordToday,
  };
  return (
    <ListRow
      itemId={project.id}
      href={projectHref(project.id)}
      testId="project-row"
      title={project.name}
      meta={projectRowMeta(summary, today)}
      leading={<ProjectIconTile />}
      trailing={
        recordedToday ? (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-plume-pale px-2 py-0.5 text-xs font-bold whitespace-nowrap text-plume"
            data-testid="project-row-today"
          >
            <CircleCheck className="size-3.5" strokeWidth={2.25} aria-hidden />
            {t("codeProjects.row.today")}
          </span>
        ) : null
      }
      swipeRight={swipeRight}
      swipeLeft={
        onDelete
          ? {
              label: t("codeProjects.action.delete"),
              icon: <Trash2 className="size-5" strokeWidth={2} aria-hidden />,
              onCommit: onDelete,
            }
          : null
      }
      onActions={onActions}
    />
  );
}
