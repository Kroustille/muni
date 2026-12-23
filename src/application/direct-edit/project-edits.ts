import type { CodeProject } from "@/domain/code-project";
import { projectDayId } from "@/domain/project-day";

import type { CodeProjectPatch } from "../code-projects/project-use-cases";
import type { FieldEdit } from "./types";

export type ProjectFieldEdit = Extract<FieldEdit, { owner: { kind: "code_project" } }>;
export type ProjectDayEdit = Extract<FieldEdit, { owner: { kind: "code_progress" } }>;

/** `change` may run twice: a pure function. */
export const projectEdit = (
  id: string,
  change: (current: CodeProject) => CodeProjectPatch,
): ProjectFieldEdit => ({ owner: { kind: "code_project", id }, change });

/**
 * A day's note (020 FR-009). `recorded`: the owner had recorded the day when its note was opened. On
 * a day held only by ideas, words typed then taken back leave nothing, even when the app went to the
 * background in between and saved them (024 FR-014).
 */
export const dayNoteEdit = (
  { projectId, day, recorded }: { projectId: string; day: string; recorded: boolean },
  note: string | null,
): ProjectDayEdit => ({
  owner: { kind: "code_progress", id: projectDayId(projectId, day) },
  change: () => (note === null && !recorded ? { note, recorded: false } : { note }),
});
