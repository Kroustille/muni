import { describe, expect, it } from "vitest";

import { summarizeProjects } from "@/application/code-projects/derived";
import { partitionProjects } from "@/application/code-projects/list-partition";
import { createCodeProgressUseCases } from "@/application/code-projects/progress-use-cases";
import { createCodeProjectUseCases } from "@/application/code-projects/project-use-cases";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import {
  OTHER_PROJECT_ID,
  PROJECT_ID,
  archivedProject,
  buildHistory,
  buildProject,
  memoryCodeProjectStores,
  memoryMeta,
} from "./fixtures";

const TODAY = "2026-12-10";
const THIRD_ID = "00000000-0000-4000-8000-000000000003";

let nextId = 0;
function setup(initial: { projects?: CodeProject[]; progress?: CodeProgress[] }) {
  const deps = {
    stores: memoryCodeProjectStores(initial),
    meta: memoryMeta(),
    idGenerator: { newId: () => `bbbbbbbb-0000-4000-8000-${String(++nextId).padStart(12, "0")}` },
    now: () => Date.parse("2026-12-10T20:00:00.000Z"),
    today: () => TODAY,
  };
  return { projects: createCodeProjectUseCases(deps), progress: createCodeProgressUseCases(deps) };
}

describe("partitionProjects (020 US3)", () => {
  it("splits live and archived projects, each in the list order, with their counts", async () => {
    const projects = [
      buildProject({ name: "Carnet" }),
      archivedProject({ id: OTHER_PROJECT_ID, name: "Ancien site" }),
      buildProject({ id: THIRD_ID, name: "Budget" }),
    ];
    const progress = await buildHistory(OTHER_PROJECT_ID, ["2026-12-09", "2026-12-01"]);
    const { live, archived } = partitionProjects(summarizeProjects(projects, progress, TODAY));
    expect(live.map((row) => row.project.name)).toEqual(["Budget", "Carnet"]);
    expect(archived.map((row) => row.project.name)).toEqual(["Ancien site"]);
    // An archived project keeps its progress in its counts.
    expect(archived[0]).toMatchObject({ daysTotal: 2, lastProgressOn: "2026-12-09" });
  });

  it("keeps an archived project's progress in the récap inputs and archived after a tap", async () => {
    const history = await buildHistory(PROJECT_ID, ["2026-12-08"]);
    const { projects, progress } = setup({ projects: [archivedProject()], progress: history });
    expect(await progress.listProgress()).toHaveLength(1);
    await progress.recordProgress(PROJECT_ID);
    expect((await projects.getProject(PROJECT_ID))?.archivedAt).not.toBeNull();
    expect(await progress.listProgress()).toHaveLength(2);
  });

  it("hides a deleted project with its progress, and brings both back on restore", async () => {
    const history = await buildHistory(PROJECT_ID, ["2026-12-08", "2026-12-09"]);
    const { projects, progress } = setup({ projects: [buildProject()], progress: history });
    await projects.deleteProject(PROJECT_ID);
    const afterDelete = summarizeProjects(
      await projects.listProjects({ includeDeleted: true }),
      await progress.listProgress(),
      TODAY,
    );
    expect(partitionProjects(afterDelete)).toEqual({ live: [], archived: [] });
    expect(await progress.listProgress()).toEqual([]);

    await projects.restoreProject(PROJECT_ID);
    const restored = partitionProjects(
      summarizeProjects(await projects.listProjects(), await progress.listProgress(), TODAY),
    );
    expect(restored.live).toHaveLength(1);
    expect(restored.live[0]?.daysTotal).toBe(2);
  });
});
