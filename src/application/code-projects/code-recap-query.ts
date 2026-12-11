import type { CodeProjectsLocalStores } from "@/application/ports/code-projects-repositories";
import type {
  CodeProgressRecapRow,
  CodeProjectsRecapRepository,
} from "@/application/ports/code-projects-recap-repository";

/**
 * Days of code read from the device stores (020 US5), so Récap, Fil de vie, Réalisations and
 * « Ta semaine » count them the same way, offline. Removed days are left out; a deleted
 * project's days come back marked `parentDeleted` (the contributor skips them).
 */
export function createCodeProjectsRecapQuery(stores: {
  projects: Pick<CodeProjectsLocalStores["projects"], "list">;
  progress: Pick<CodeProjectsLocalStores["progress"], "list">;
}): CodeProjectsRecapRepository {
  return {
    async listProgressInRange(from, to) {
      const [projects, progress] = await Promise.all([
        stores.projects.list(true),
        stores.progress.list(),
      ]);
      const byId = new Map(projects.map((project) => [project.id, project]));
      const rows: CodeProgressRecapRow[] = [];
      for (const row of progress) {
        if (row.deletedAt !== null || row.progressOn < from || row.progressOn > to) continue;
        const project = byId.get(row.projectId);
        rows.push({
          id: row.id,
          projectId: row.projectId,
          projectName: project?.name ?? "",
          progressOn: row.progressOn,
          note: row.note,
          parentDeleted: project === undefined || project.deletedAt !== null,
        });
      }
      return rows.sort(
        (a, b) => a.progressOn.localeCompare(b.progressOn) || a.id.localeCompare(b.id),
      );
    },
  };
}
