"use client";

import { CircleCheck, Trash2 } from "lucide-react";

import type { ProjectSummary } from "@/application/code-projects/derived";
import { FEATURE_VISUAL, domainColor, domainTint } from "@/components/list-type-visual";
import { ListRow, type RowSwipeAction } from "@/components/rows/ListRow";
import type { ProjectIdeaGlance } from "@/domain/ideas/project-ideas";
import { t } from "@/i18n";
import { projectHref, projectIdeaGlanceText, projectRowMeta } from "./code-projects-format";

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
  /** 024 FR-018: its open ideas and the next one; no line without open ideas. */
  glance?: ProjectIdeaGlance | null;
};

/** One project in « Projets » (020 ui-routes): tile, name, last progress, « Aujourd'hui ». */
export function ProjectRow({
  summary,
  today,
  onRecordToday,
  onDelete,
  onActions,
  glance = null,
}: ProjectRowProps) {
  const { project, recordedToday } = summary;
  const meta = projectRowMeta(summary, today);
  const ideas = projectIdeaGlanceText(glance);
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
      meta={
        ideas === null ? (
          meta
        ) : (
          // Two lines, each cut with « … » on its own (FR-018).
          <>
            <span className="block truncate">{meta}</span>
            <span className="block truncate" data-testid="project-row-ideas">
              {ideas}
            </span>
          </>
        )
      }
      leading={<ProjectIconTile />}
      trailing={
        recordedToday ? (
          ideas === null ? (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-plume-pale px-2 py-0.5 text-xs font-bold whitespace-nowrap text-plume"
              data-testid="project-row-today"
            >
              <CircleCheck className="size-3.5" strokeWidth={2.25} aria-hidden />
              {t("codeProjects.row.today")}
            </span>
          ) : (
            // With the ideas line (024 T2437), the check alone leaves « Prochaine » room at 390 px;
            // « Dernière avancée : aujourd'hui » already says it in words.
            <span
              className="inline-flex size-6 items-center justify-center rounded-full bg-plume-pale text-plume"
              title={t("codeProjects.row.today")}
              data-testid="project-row-today"
            >
              <CircleCheck className="size-3.5" strokeWidth={2.25} aria-hidden />
              <span className="sr-only">{t("codeProjects.row.today")}</span>
            </span>
          )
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
