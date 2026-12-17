"use client";

import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  CalendarCheck,
  FolderInput,
  FolderMinus,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from "lucide-react";

import { Sheet } from "@/components/ui/Sheet";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import type { Item } from "@/domain/item";
import { t, type MessageKey } from "@/i18n";

export type ProjectIdeaAction =
  | "realizedOtherDay"
  | "changeDay"
  | "moveToTop"
  | "moveUp"
  | "moveDown"
  | "reopen"
  | "changeProject"
  | "detach"
  | "archive"
  | "delete";

const LABEL: Record<ProjectIdeaAction, MessageKey> = {
  realizedOtherDay: "projectIdeas.menu.realizedOtherDay",
  changeDay: "projectIdeas.detail.changeDay",
  moveToTop: "projectIdeas.menu.moveToTop",
  moveUp: "projectIdeas.menu.moveUp",
  moveDown: "projectIdeas.menu.moveDown",
  reopen: "projectIdeas.menu.reopen",
  changeProject: "projectIdeas.menu.changeProject",
  detach: "projectIdeas.menu.detach",
  archive: "projectIdeas.menu.archive",
  delete: "projectIdeas.menu.delete",
};

const ICON: Record<ProjectIdeaAction, LucideIcon> = {
  realizedOtherDay: CalendarCheck,
  changeDay: CalendarCheck,
  moveToTop: ArrowUpToLine,
  moveUp: ArrowUp,
  moveDown: ArrowDown,
  reopen: RotateCcw,
  changeProject: FolderInput,
  detach: FolderMinus,
  archive: Archive,
  delete: Trash2,
};

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold transition-colors duration-150 hover:bg-brume";

/**
 * A project idea's choices without a gesture (024 FR-006, FR-009, WCAG 2.5.1): the order
 * actions, the day, the project, « Archiver » and a quiet « Supprimer » (an undo toast follows).
 */
export function ProjectIdeaMenuSheet({
  idea,
  actions,
  onAction,
  onClose,
}: {
  idea: Item | null;
  actions: readonly ProjectIdeaAction[];
  onAction: (idea: Item, action: ProjectIdeaAction) => void;
  onClose: () => void;
}) {
  if (idea === null) return null;
  return (
    <Sheet open onClose={onClose} title={ideaDisplayTitle(idea)} testId="project-idea-menu-sheet">
      <ul className="flex flex-col gap-1 pb-2">
        {actions.map((action) => {
          const Icon = ICON[action];
          const quiet = action === "delete";
          return (
            <li key={action}>
              <button
                type="button"
                data-testid={`project-idea-action-${action}`}
                className={`${ROW} ${quiet ? "text-sourdine" : "text-encre"}`}
                onClick={() => {
                  onClose();
                  onAction(idea, action);
                }}
              >
                <span aria-hidden className={`inline-flex ${quiet ? "" : "text-sourdine"}`}>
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

/** The menu of an open idea at `index` of `count` (the order actions it can take). */
export function openIdeaActions(index: number, count: number): ProjectIdeaAction[] {
  const actions: ProjectIdeaAction[] = ["realizedOtherDay"];
  if (index > 0) actions.push("moveToTop", "moveUp");
  if (index < count - 1) actions.push("moveDown");
  actions.push("changeProject", "detach", "archive", "delete");
  return actions;
}

export const REALIZED_IDEA_ACTIONS: readonly ProjectIdeaAction[] = [
  "changeDay",
  "reopen",
  "changeProject",
  "detach",
  "archive",
  "delete",
];

export const ARCHIVED_IDEA_ACTIONS: readonly ProjectIdeaAction[] = [
  "reopen",
  "changeProject",
  "detach",
  "delete",
];
