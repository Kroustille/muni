import type { CodeProjectsLocalStores } from "@/application/ports/code-projects-repositories";
import type {
  CodeProgressRecapRow,
  CodeProjectsRecapRepository,
} from "@/application/ports/code-projects-recap-repository";
import type { ItemRepository } from "@/application/ports/item-repository";
import { codeProgressId } from "@/domain/code-progress";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import { daysByProject } from "./project-days";

/**
 * Days of code read from the device stores (020 US5), so Récap, Fil de vie, Réalisations and
 * « Ta semaine » count them the same way, offline. Removed days are left out; a deleted
 * project's days come back marked `parentDeleted` (the contributor skips them).
 *
 * 024: one row per project day, the union of the recorded days and the days its ideas (read from
 * the items store) were realized on. A recorded day keeps its row's id; a day held only by ideas
 * takes `codeProgressId(project, day)`, the id its row would have, so every reader counts the day
 * once and a later manual record of it keeps the same source id.
 */
export function createCodeProjectsRecapQuery(stores: {
  projects: Pick<CodeProjectsLocalStores["projects"], "list">;
  progress: Pick<CodeProjectsLocalStores["progress"], "list">;
  /** The items store (024); without it, only recorded days are read. */
  items?: Pick<ItemRepository, "query">;
}): CodeProjectsRecapRepository {
  return {
    async listProgressInRange(from, to) {
      const [projects, progress, ideas] = await Promise.all([
        stores.projects.list(true),
        stores.progress.list(),
        stores.items?.query({ type: "idea" }) ?? Promise.resolve([]),
      ]);
      const byId = new Map(projects.map((project) => [project.id, project]));
      const rows: CodeProgressRecapRow[] = [];
      for (const [projectId, days] of daysByProject(progress, ideas)) {
        const project = byId.get(projectId);
        // An idea whose project this device does not hold is a free idea (024 orphan rule).
        if (project === undefined && !progress.some((row) => row.projectId === projectId)) continue;
        for (const { day, progress: row, ideas: realized } of days.values()) {
          if (day < from || day > to) continue;
          rows.push({
            id: row?.id ?? (await codeProgressId(projectId, day)),
            projectId,
            projectName: project?.name ?? "",
            progressOn: day,
            note: row?.note ?? null,
            recorded: row !== undefined,
            parentDeleted: project === undefined || project.deletedAt !== null,
            realizedIdeas: realized.map((idea) => ({ id: idea.id, title: ideaDisplayTitle(idea) })),
          });
        }
      }
      return rows.sort(
        (a, b) => a.progressOn.localeCompare(b.progressOn) || a.id.localeCompare(b.id),
      );
    },
    async liveProjectIds() {
      const projects = await stores.projects.list(true);
      return new Set(projects.filter((project) => project.deletedAt === null).map((p) => p.id));
    },
  };
}
