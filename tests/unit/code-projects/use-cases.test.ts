import { describe, expect, it } from "vitest";

import {
  createCodeProgressUseCases,
  type CodeProgressUseCases,
} from "@/application/code-projects/progress-use-cases";
import {
  createCodeProjectUseCases,
  type CodeProjectUseCases,
} from "@/application/code-projects/project-use-cases";
import { CodeProjectError, type CodeProject } from "@/domain/code-project";
import { CodeProgressError, codeProgressId, type CodeProgress } from "@/domain/code-progress";
import {
  PROJECT_ID,
  archivedProject,
  buildProgress,
  buildProject,
  deletedProject,
  memoryCodeProjectStores,
  memoryMeta,
} from "./fixtures";

const TODAY = "2026-12-10";
const NOW_MS = Date.parse("2026-12-10T20:00:00.000Z");

let nextId = 0;
const idGenerator = {
  newId: () => `aaaaaaaa-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
};

function setup(initial: { projects?: CodeProject[]; progress?: CodeProgress[] } = {}) {
  const stores = memoryCodeProjectStores(initial);
  let clock = NOW_MS;
  const deps = {
    stores,
    meta: memoryMeta(),
    idGenerator,
    now: () => (clock += 1000),
    today: () => TODAY,
  };
  const projects: CodeProjectUseCases = createCodeProjectUseCases(deps);
  const progress: CodeProgressUseCases = createCodeProgressUseCases(deps);
  return { stores, projects, progress };
}

async function rejectionCode(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (error) {
    if (error instanceof CodeProjectError || error instanceof CodeProgressError) return error.code;
    throw error;
  }
  throw new Error("expected a rejection");
}

describe("project use cases", () => {
  it("creates a project with a name only, offline, stamping every field", async () => {
    const { projects, stores } = setup();
    const created = await projects.createProject({ name: "  Carnet de recettes " });
    expect(created).toMatchObject({
      name: "Carnet de recettes",
      url: null,
      links: [],
      archivedAt: null,
      deletedAt: null,
    });
    expect(Object.keys(created.fieldsUpdatedAt).sort()).toEqual(
      ["archivedAt", "deletedAt", "links", "name", "url"].sort(),
    );
    expect(stores.projects.queued.has(created.id)).toBe(true);
    expect(await projects.listProjects()).toEqual([created]);
  });

  it("creates with a link, and refuses a bad name or link", async () => {
    const { projects } = setup();
    const created = await projects.createProject({
      name: "Outil de budget",
      url: " https://forge.example/someone/budget ",
    });
    expect(created.url).toBe("https://forge.example/someone/budget");
    expect(await rejectionCode(projects.createProject({ name: "  " }))).toBe("name_required");
    expect(
      await rejectionCode(projects.createProject({ name: "X", url: "javascript:alert(1)" })),
    ).toBe("url_invalid");
  });

  it("renames, sets and clears the link, stamping only what changed", async () => {
    const { projects } = setup({ projects: [buildProject({ fieldsUpdatedAt: { url: "0-0-x" } })] });
    const renamed = await projects.updateProject(PROJECT_ID, { name: "Carnet" });
    expect(renamed.name).toBe("Carnet");
    expect(Object.keys(renamed.fieldsUpdatedAt).sort()).toEqual(["name", "url"]);
    expect(renamed.fieldsUpdatedAt.url).toBe("0-0-x");

    const linked = await projects.updateProject(PROJECT_ID, { url: "https://forge.example/c" });
    expect(linked.url).toBe("https://forge.example/c");
    expect(linked.fieldsUpdatedAt.url).not.toBe("0-0-x");
    expect(linked.fieldsUpdatedAt.name).toBe(renamed.fieldsUpdatedAt.name);

    const cleared = await projects.updateProject(PROJECT_ID, { url: "" });
    expect(cleared.url).toBeNull();
  });

  it("archives, unarchives, deletes and restores", async () => {
    const { projects } = setup({ projects: [buildProject()] });
    expect((await projects.archiveProject(PROJECT_ID)).archivedAt).not.toBeNull();
    expect((await projects.unarchiveProject(PROJECT_ID)).archivedAt).toBeNull();
    const deleted = await projects.deleteProject(PROJECT_ID);
    expect(deleted.deletedAt).not.toBeNull();
    expect(Object.keys(deleted.fieldsUpdatedAt).sort()).toEqual(["archivedAt", "deletedAt"]);
    expect(await projects.listProjects()).toEqual([]);
    expect(await projects.getProject(PROJECT_ID)).toBeUndefined();
    expect(await projects.getProject(PROJECT_ID, { includeDeleted: true })).toBeDefined();
    expect((await projects.restoreProject(PROJECT_ID)).deletedAt).toBeNull();
    expect(await projects.listProjects()).toHaveLength(1);
  });

  it("refuses to edit a project that does not exist", async () => {
    const { projects } = setup();
    expect(await rejectionCode(projects.updateProject(PROJECT_ID, { name: "X" }))).toBe(
      "not_found",
    );
  });
});

describe("recordProgress", () => {
  it("creates today's row with the derived id and every field stamped", async () => {
    const { progress, stores } = setup({ projects: [buildProject()] });
    const result = await progress.recordProgress(PROJECT_ID);
    expect(result.kind).toBe("created");
    expect(result.progress).toMatchObject({
      id: await codeProgressId(PROJECT_ID, TODAY),
      projectId: PROJECT_ID,
      progressOn: TODAY,
      note: null,
      deletedAt: null,
    });
    expect(Object.keys(result.progress.fieldsUpdatedAt).sort()).toEqual(
      ["deletedAt", "note", "progressOn", "projectId"].sort(),
    );
    expect(stores.progress.queued.has(result.progress.id)).toBe(true);
  });

  it("adds nothing on a second tap of the same day", async () => {
    const { progress, stores } = setup({ projects: [buildProject()] });
    await progress.recordProgress(PROJECT_ID);
    const writes = stores.progress.writes();
    const second = await progress.recordProgress(PROJECT_ID);
    expect(second.kind).toBe("already_recorded");
    expect(stores.progress.writes()).toBe(writes);
    expect(await progress.listProgress(PROJECT_ID)).toHaveLength(1);
  });

  it("restores a removed day with its note kept", async () => {
    const removed = await buildProgress({
      progressOn: "2026-12-01",
      note: "refonte du login",
      deletedAt: "2026-12-02T10:00:00.000Z",
      fieldsUpdatedAt: { note: "1-0-x", deletedAt: "1-0-x" },
    });
    const { progress } = setup({ projects: [buildProject()], progress: [removed] });
    const result = await progress.recordProgress(PROJECT_ID, "2026-12-01");
    expect(result.kind).toBe("restored");
    expect(result.progress.deletedAt).toBeNull();
    expect(result.progress.note).toBe("refonte du login");
    expect(result.progress.fieldsUpdatedAt.note).toBe("1-0-x");
    expect(result.progress.fieldsUpdatedAt.deletedAt).not.toBe("1-0-x");
  });

  it("refuses a future day and a deleted project, accepts an archived one", async () => {
    const { progress } = setup({
      projects: [deletedProject(), archivedProject({ id: "00000000-0000-4000-8000-000000000002" })],
    });
    expect(await rejectionCode(progress.recordProgress(PROJECT_ID, "2026-12-11"))).toBe(
      "future_day",
    );
    expect(await rejectionCode(progress.recordProgress(PROJECT_ID))).toBe("project_not_found");
    expect(await rejectionCode(progress.recordProgress(PROJECT_ID, "not-a-day"))).toBe(
      "invalid_day",
    );
    const archived = await progress.recordProgress("00000000-0000-4000-8000-000000000002");
    expect(archived.kind).toBe("created");
  });

  it("undoes exactly what the tap did", async () => {
    const removed = await buildProgress({
      progressOn: "2026-12-01",
      deletedAt: "2026-12-02T10:00:00.000Z",
    });
    const { progress } = setup({ projects: [buildProject()], progress: [removed] });

    const created = await progress.recordProgress(PROJECT_ID);
    await progress.undoRecord(created);
    expect(await progress.listProgress(PROJECT_ID)).toEqual([]);

    const restored = await progress.recordProgress(PROJECT_ID, "2026-12-01");
    await progress.undoRecord(restored);
    expect(await progress.listProgress(PROJECT_ID)).toEqual([]);

    await progress.recordProgress(PROJECT_ID);
    const again = await progress.recordProgress(PROJECT_ID);
    await progress.undoRecord(again);
    expect(await progress.listProgress(PROJECT_ID)).toHaveLength(1);
  });
});

describe("remove, restore and note", () => {
  it("removes and restores a day, stamping only deletedAt", async () => {
    const { progress } = setup({ projects: [buildProject()] });
    const { progress: row } = await progress.recordProgress(PROJECT_ID, "2026-12-09");
    const removed = await progress.removeProgress(PROJECT_ID, "2026-12-09");
    expect(removed.deletedAt).not.toBeNull();
    expect(removed.fieldsUpdatedAt.note).toBe(row.fieldsUpdatedAt.note);
    expect(await progress.listProgress(PROJECT_ID)).toEqual([]);
    const restored = await progress.restoreProgress(PROJECT_ID, "2026-12-09");
    expect(restored.deletedAt).toBeNull();
    expect(await progress.listProgress(PROJECT_ID)).toHaveLength(1);
  });

  it("sets, edits and clears the note, recorded or removed", async () => {
    const { progress } = setup({ projects: [buildProject()] });
    await progress.recordProgress(PROJECT_ID, "2026-12-09");
    const noted = await progress.setNote(PROJECT_ID, "2026-12-09", "  refonte du login ");
    expect(noted.note).toBe("refonte du login");
    await progress.removeProgress(PROJECT_ID, "2026-12-09");
    const edited = await progress.setNote(PROJECT_ID, "2026-12-09", "refonte du login, suite");
    expect(edited.note).toBe("refonte du login, suite");
    expect(edited.deletedAt).not.toBeNull();
    expect((await progress.setNote(PROJECT_ID, "2026-12-09", "   ")).note).toBeNull();
    expect(await rejectionCode(progress.setNote(PROJECT_ID, "2026-12-09", "x".repeat(281)))).toBe(
      "note_too_long",
    );
    expect(await rejectionCode(progress.setNote(PROJECT_ID, "2026-12-08", "x"))).toBe(
      "progress_not_found",
    );
  });

  it("hides the progress of a deleted project", async () => {
    const row = await buildProgress();
    const { progress, projects } = setup({ projects: [buildProject()], progress: [row] });
    expect(await progress.listProgress()).toHaveLength(1);
    await projects.deleteProject(PROJECT_ID);
    expect(await progress.listProgress()).toEqual([]);
    expect(await progress.listProgress(PROJECT_ID)).toEqual([]);
  });
});
