/**
 * A day of a project, as its page shows and edits it (028 FR-042): the owner recorded it, or the
 * project's ideas alone hold it (024 FR-013).
 */
export type ProjectDayRow = {
  /** Set once the day is no longer one of the project's: removed, or its project was. */
  deletedAt: string | null;
  recorded: boolean;
  note: string | null;
  /** The note a day held only by ideas had when it was removed: it is not shown. */
  keptNote: string | null;
};

/** What it doesn't name stays. A note on a day not recorded yet records it (024 FR-014). */
export type ProjectDayPatch = Partial<Pick<ProjectDayRow, "recorded" | "note" | "keptNote">>;

const DAY_ID = /^(.+)\.(\d{4}-\d{2}-\d{2})$/u;

/** One id for the project and the day, read back with `projectDayOf`: a day may have no row yet. */
export const projectDayId = (projectId: string, day: string): string => `${projectId}.${day}`;

export function projectDayOf(id: string): { projectId: string; day: string } | null {
  const [, projectId, day] = DAY_ID.exec(id) ?? [];
  return projectId === undefined || day === undefined ? null : { projectId, day };
}
