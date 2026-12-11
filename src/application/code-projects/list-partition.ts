import type { ProjectSummary } from "./derived";

export type ProjectPartition = {
  /** Shown in « Projets » and counted in its header. */
  live: ProjectSummary[];
  /** Under « Archivés · {n} », same order; their progress still counts everywhere (FR-016). */
  archived: ProjectSummary[];
};

/** « Projets » and its « Archivés » disclosure (020 US3); deleted projects are in neither. */
export function partitionProjects(summaries: readonly ProjectSummary[]): ProjectPartition {
  const live: ProjectSummary[] = [];
  const archived: ProjectSummary[] = [];
  for (const summary of summaries) {
    if (summary.project.deletedAt !== null) continue;
    (summary.project.archivedAt === null ? live : archived).push(summary);
  }
  return { live, archived };
}
