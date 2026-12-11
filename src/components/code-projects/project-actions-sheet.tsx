"use client";

import {
  Archive,
  ArchiveRestore,
  CircleCheck,
  Pencil,
  Trash2,
  type LucideIcon,
} from "lucide-react";

import { Sheet } from "@/components/ui/Sheet";
import type { CodeProject } from "@/domain/code-project";
import { t, type MessageKey } from "@/i18n";

export type ProjectAction = "today" | "yesterday" | "edit" | "archive" | "unarchive" | "delete";

export type ProjectActionsSheetProps = {
  project: CodeProject | null;
  actions: readonly ProjectAction[];
  /** Days already noted: their action shows a check (a tap writes nothing). */
  done?: Partial<Record<ProjectAction, boolean>>;
  onAction: (project: CodeProject, action: ProjectAction) => void;
  onClose: () => void;
  /** `project-action` (row sheet) or `project-menu` (page « ⋯ »). */
  testIdPrefix: string;
  testId: string;
};

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold transition-colors duration-150 hover:bg-brume";

const LABEL: Record<ProjectAction, MessageKey> = {
  today: "codeProjects.action.today",
  yesterday: "codeProjects.action.yesterday",
  edit: "codeProjects.action.edit",
  archive: "codeProjects.action.archive",
  unarchive: "codeProjects.action.unarchive",
  delete: "codeProjects.action.delete",
};

const ICON: Record<ProjectAction, LucideIcon> = {
  today: CircleCheck,
  yesterday: CircleCheck,
  edit: Pencil,
  archive: Archive,
  unarchive: ArchiveRestore,
  delete: Trash2,
};

/**
 * A project's choices without a gesture (WCAG 2.5.1): the row's long-press / « Actions » button
 * (« Avancé aujourd'hui », « Avancé hier », « Archiver », « Supprimer ») and the page's « ⋯ »
 * (« Modifier », « Archiver », « Supprimer »). « Supprimer » stays quiet: an undo toast follows.
 */
export function ProjectActionsSheet({
  project,
  actions,
  done = {},
  onAction,
  onClose,
  testIdPrefix,
  testId,
}: ProjectActionsSheetProps) {
  if (project === null) return null;
  return (
    <Sheet open onClose={onClose} title={project.name} testId={testId}>
      <ul className="flex flex-col gap-1 pb-2">
        {actions.map((action) => {
          const Icon = ICON[action];
          const pressed = done[action] === true;
          return (
            <li key={action}>
              <button
                type="button"
                aria-pressed={action === "today" || action === "yesterday" ? pressed : undefined}
                data-testid={`${testIdPrefix}-${action}`}
                className={`${ROW} ${
                  action === "delete"
                    ? "text-sourdine"
                    : pressed
                      ? "bg-plume-pale text-plume"
                      : "text-encre"
                }`}
                onClick={() => {
                  onClose();
                  onAction(project, action);
                }}
              >
                <span
                  aria-hidden
                  className={`inline-flex ${pressed || action === "delete" ? "" : "text-sourdine"}`}
                >
                  <Icon className="size-5" strokeWidth={1.75} />
                </span>
                {t(LABEL[action])}
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
