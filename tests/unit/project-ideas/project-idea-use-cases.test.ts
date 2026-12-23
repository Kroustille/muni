import { describe, expect, it } from "vitest";

import { createCodeProgressUseCases } from "@/application/code-projects/progress-use-cases";
import { createCodeProjectUseCases } from "@/application/code-projects/project-use-cases";
import { projectDays } from "@/application/code-projects/project-days";
import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import {
  ProjectIdeaError,
  createProjectIdeaUseCases,
  isFreeIdea,
} from "@/application/project-ideas/project-idea-use-cases";
import { compareProjectIdeas } from "@/domain/ideas/project-rank";
import type { Item } from "@/domain/item";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { memoryCodeProjectStores } from "../code-projects/fixtures";
import {
  ARCHIVED_PROJECT_ID,
  DELETED_PROJECT_ID,
  FIXED_NOW,
  LIVE_PROJECT_ID,
  OTHER_PROJECT_ID,
  TODAY,
  UNKNOWN_PROJECT_ID,
  YESTERDAY,
  addDays,
  archivedOne,
  buildProjectIdea,
  deletedOne,
  liveProject,
  otherProject,
} from "./fixtures";

/**
 * 024 T2416 (plan § Release 2 — use cases): each use case with in-memory stores; the one-stamp
 * rule; undo; future days refused; `isFreeIdea`; a project deleted and restored with its ideas.
 */

let ids = 0;

function setup(initialIdeas: Item[] = []) {
  const repository = new InMemoryItemRepository();
  for (const idea of initialIdeas) void repository.put(idea, { enqueue: false });
  let clock = FIXED_NOW;
  const now = () => (clock += 1_000);
  const idGenerator = {
    newId: () => `02416000-0000-4000-8000-${String((ids += 1)).padStart(12, "0")}`,
  };
  void repository.meta.set("deviceId", "device-a");
  const items = createItemUseCases({ repository, idGenerator, now });
  const ideas = createIdeaUseCases({ items });
  const stores = memoryCodeProjectStores({
    projects: [liveProject(), otherProject(), archivedOne(), deletedOne()],
  });
  const deps = { stores, meta: repository.meta, idGenerator, now, today: () => TODAY };
  const projects = createCodeProjectUseCases(deps);
  const progress = createCodeProgressUseCases(deps);
  const useCases = createProjectIdeaUseCases({
    items,
    ideas,
    projects,
    deletedIdeas: async () =>
      (await repository.query({ type: "idea", includeDeleted: true })).filter(
        ({ deletedAt }) => deletedAt !== null,
      ),
    today: () => TODAY,
  });
  return { repository, items, ideas, projects, progress, stores, useCases };
}

async function addThree(useCases: ReturnType<typeof setup>["useCases"]) {
  const first = await useCases.addProjectIdea(LIVE_PROJECT_ID, "Export CSV des lectures");
  const second = await useCases.addProjectIdea(LIVE_PROJECT_ID, "Tri par date dans les souvenirs");
  const third = await useCases.addProjectIdea(LIVE_PROJECT_ID, "Mode sombre");
  return { first, second, third };
}

const titlesOf = (list: readonly Item[]) => list.map((idea) => idea.title);

describe("addProjectIdea", () => {
  it("creates an open idea of the project at the end, in one write", async () => {
    const { useCases, repository } = setup();
    const { first, second } = await addThree(useCases);
    expect(first).toMatchObject({
      type: "idea",
      status: "open",
      projectId: LIVE_PROJECT_ID,
      notes: "Export CSV des lectures",
    });
    expect(first.projectRank! < second.projectRank!).toBe(true);
    const stamps = first.fieldsUpdatedAt;
    expect(stamps.projectId).toBe(stamps.notes);
    expect(stamps.projectRank).toBe(stamps.notes);
    expect(await repository.outbox()).toHaveLength(3);
    const { open } = await useCases.listProjectIdeas(LIVE_PROJECT_ID);
    expect(titlesOf(open)).toEqual([
      "Export CSV des lectures",
      "Tri par date dans les souvenirs",
      "Mode sombre",
    ]);
  });

  it("refuses a deleted or unknown project and a blank text", async () => {
    const { useCases } = setup();
    await expect(useCases.addProjectIdea(DELETED_PROJECT_ID, "Idée")).rejects.toThrow(
      ProjectIdeaError,
    );
    await expect(useCases.addProjectIdea(UNKNOWN_PROJECT_ID, "Idée")).rejects.toThrow(
      ProjectIdeaError,
    );
    await expect(useCases.addProjectIdea(LIVE_PROJECT_ID, "   ")).rejects.toThrow();
  });

  it("accepts an archived project (reachable from « Archivés »)", async () => {
    const { useCases } = setup();
    const idea = await useCases.addProjectIdea(ARCHIVED_PROJECT_ID, "Refaire le pied de page");
    expect(idea.projectId).toBe(ARCHIVED_PROJECT_ID);
  });
});

/**
 * `reorderIdea(id, { before, after })`: `before` is the idea that ends right above the moved one,
 * `after` the one right below (the drop neighbours), as in `rankBetween(before, after)`.
 */
describe("order", () => {
  it("« Mettre en haut », « Monter » and « Descendre » write only the moved idea's rank", async () => {
    const { useCases, repository } = setup();
    const { first, second, third } = await addThree(useCases);
    await repository.clearOutbox(await repository.outbox());

    await useCases.moveToTop(third.id);
    expect(await repository.outbox()).toEqual([third.id]);
    expect(titlesOf((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open)).toEqual([
      third.title,
      first.title,
      second.title,
    ]);

    await useCases.moveDown(third.id);
    expect(titlesOf((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open)).toEqual([
      first.title,
      third.title,
      second.title,
    ]);
    await useCases.moveUp(second.id);
    expect(titlesOf((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open)).toEqual([
      first.title,
      second.title,
      third.title,
    ]);
    const moved = await useCases.moveDown(third.id);
    expect(moved.projectRank).toBe(
      (await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open[2]!.projectRank,
    );
    const top = await useCases.moveUp(first.id);
    expect(top.id).toBe(first.id);
  });

  it("reorders by drop neighbours", async () => {
    const { useCases } = setup();
    const { first, second, third } = await addThree(useCases);
    await useCases.reorderIdea(first.id, { before: second.id, after: third.id });
    expect(titlesOf((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open)).toEqual([
      second.title,
      first.title,
      third.title,
    ]);
    await useCases.reorderIdea(third.id, { after: second.id });
    expect(titlesOf((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open)).toEqual([
      third.title,
      second.title,
      first.title,
    ]);
    await useCases.reorderIdea(third.id, { before: first.id });
    expect(titlesOf((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open)).toEqual([
      second.title,
      first.title,
      third.title,
    ]);
  });

  it("moves across two ideas that share a key (two devices appended at once)", async () => {
    const tie = "a1";
    const a = buildProjectIdea({
      id: "0000000a-0000-4000-8000-000000000024",
      projectId: LIVE_PROJECT_ID,
      projectRank: "a0",
      text: "A",
    });
    const b = buildProjectIdea({
      id: "0000000b-0000-4000-8000-000000000024",
      projectId: LIVE_PROJECT_ID,
      projectRank: tie,
      text: "B",
    });
    const c = buildProjectIdea({
      id: "0000000c-0000-4000-8000-000000000024",
      projectId: LIVE_PROJECT_ID,
      projectRank: tie,
      text: "C",
    });
    const d = buildProjectIdea({
      id: "0000000d-0000-4000-8000-000000000024",
      projectId: LIVE_PROJECT_ID,
      projectRank: "a2",
      text: "D",
    });
    const up = setup([a, b, c, d]).useCases;
    await up.moveUp(d.id);
    const afterUp = titlesOf((await up.listProjectIdeas(LIVE_PROJECT_ID)).open);
    expect(afterUp.indexOf("D")).toBeLessThan(afterUp.indexOf("C"));

    const down = setup([a, b, c, d]).useCases;
    await down.moveDown(a.id);
    const afterDown = titlesOf((await down.listProjectIdeas(LIVE_PROJECT_ID)).open);
    expect(afterDown.indexOf("A")).toBeGreaterThan(afterDown.indexOf("B"));
  });
});

describe("project actions", () => {
  it("attaches a free idea at the end, moves it, and detaches it", async () => {
    const { useCases, ideas } = setup();
    await addThree(useCases);
    const free = await ideas.createIdea({ text: "Recherche plein texte" });

    const attached = await useCases.attachIdea(free.id, LIVE_PROJECT_ID);
    const { open } = await useCases.listProjectIdeas(LIVE_PROJECT_ID);
    expect(open.at(-1)!.id).toBe(free.id);
    expect(attached.idea.projectRank).not.toBeNull();

    const moved = await useCases.moveIdea(free.id, OTHER_PROJECT_ID);
    expect(moved.idea.projectId).toBe(OTHER_PROJECT_ID);
    expect((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open).toHaveLength(3);
    expect((await useCases.listProjectIdeas(OTHER_PROJECT_ID)).open.map((i) => i.id)).toEqual([
      free.id,
    ]);

    const detached = await useCases.detachIdea(free.id);
    expect(detached.idea).toMatchObject({ projectId: null, projectRank: null });
    await useCases.undo(detached.undo);
    expect((await useCases.listProjectIdeas(OTHER_PROJECT_ID)).open.map((i) => i.id)).toEqual([
      free.id,
    ]);
  });

  it("keeps a realized idea's day when it is attached (its status stamp's day)", async () => {
    const { useCases, ideas } = setup();
    const free = await ideas.createIdea({ text: "Icône de l'app" });
    await ideas.setIdeaStatus(free.id, "realized");
    const { idea } = await useCases.attachIdea(free.id, LIVE_PROJECT_ID);
    expect(idea.status).toBe("realized");
    const { realized } = await useCases.listProjectIdeas(LIVE_PROJECT_ID);
    expect(realized.map((row) => row.id)).toEqual([free.id]);
    expect([...projectDays([], [idea]).keys()]).toHaveLength(1);
  });

  it("refuses to attach to a deleted project", async () => {
    const { useCases, ideas } = setup();
    const free = await ideas.createIdea({ text: "Une idée" });
    await expect(useCases.attachIdea(free.id, DELETED_PROJECT_ID)).rejects.toThrow(
      ProjectIdeaError,
    );
  });
});

describe("realization", () => {
  it("realizes today with one stamp on status and day, and undo restores everything", async () => {
    const { useCases, items } = setup();
    const { first } = await addThree(useCases);
    const before = (await items.getItem(first.id))!;

    const { idea, undo } = await useCases.realizeIdea(first.id);
    expect(idea).toMatchObject({ status: "realized", realizedOn: TODAY });
    expect(idea.fieldsUpdatedAt.status).toBe(idea.fieldsUpdatedAt.realizedOn);
    expect(idea.projectRank).toBe(before.projectRank);
    const lists = await useCases.listProjectIdeas(LIVE_PROJECT_ID);
    expect(lists.realized.map((row) => row.id)).toEqual([first.id]);
    expect(lists.open).toHaveLength(2);

    const restored = await useCases.undo(undo);
    expect(restored).toMatchObject({
      status: before.status,
      realizedOn: before.realizedOn,
      projectRank: before.projectRank,
      projectId: before.projectId,
    });
    expect(restored.fieldsUpdatedAt.status).toBe(restored.fieldsUpdatedAt.realizedOn);
    expect(titlesOf((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open)[0]).toBe(first.title);
  });

  it("realizes on a past day and changes the day as one unit", async () => {
    const { useCases } = setup();
    const { first } = await addThree(useCases);
    await useCases.realizeIdea(first.id, YESTERDAY);
    const { idea, undo } = await useCases.changeRealizedDay(first.id, "2026-12-01");
    expect(idea).toMatchObject({ status: "realized", realizedOn: "2026-12-01" });
    expect(idea.fieldsUpdatedAt.status).toBe(idea.fieldsUpdatedAt.realizedOn);
    expect((await useCases.undo(undo)).realizedOn).toBe(YESTERDAY);
  });

  it("refuses a future day and a malformed day", async () => {
    const { useCases } = setup();
    const { first } = await addThree(useCases);
    await expect(useCases.realizeIdea(first.id, addDays(TODAY, 1))).rejects.toMatchObject({
      code: "future_day",
    });
    await expect(useCases.realizeIdea(first.id, "17/12/2026")).rejects.toMatchObject({
      code: "invalid_day",
    });
    await useCases.realizeIdea(first.id);
    await expect(useCases.changeRealizedDay(first.id, addDays(TODAY, 2))).rejects.toMatchObject({
      code: "future_day",
    });
  });

  it("reopens at the end of the open ideas and archives without a day", async () => {
    const { useCases } = setup();
    const { first, third } = await addThree(useCases);
    await useCases.realizeIdea(first.id);
    const reopened = await useCases.reopenIdea(first.id);
    expect(reopened.idea).toMatchObject({ status: "open", realizedOn: null });
    expect((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open.at(-1)!.id).toBe(first.id);
    expect(reopened.idea.fieldsUpdatedAt.status).toBe(reopened.idea.fieldsUpdatedAt.projectRank);

    await useCases.realizeIdea(third.id, YESTERDAY);
    const archived = await useCases.archiveProjectIdea(third.id);
    expect(archived.idea).toMatchObject({ status: "archived", realizedOn: null });
    expect((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).archived.map((i) => i.id)).toEqual([
      third.id,
    ]);
    expect((await useCases.undo(archived.undo)).realizedOn).toBe(YESTERDAY);
  });

  it("lists realized ideas newest day first", async () => {
    const { useCases } = setup();
    const { first, second, third } = await addThree(useCases);
    await useCases.realizeIdea(first.id, "2026-12-01");
    await useCases.realizeIdea(second.id, TODAY);
    await useCases.realizeIdea(third.id, "2026-12-10");
    expect((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).realized.map((i) => i.id)).toEqual([
      second.id,
      third.id,
      first.id,
    ]);
  });

  it("routes 021's status changes on a project idea and keeps them plain on a free idea", async () => {
    const { useCases, ideas } = setup();
    const { first } = await addThree(useCases);
    const realized = await useCases.setIdeaStatus(first.id, "realized");
    expect(realized).toMatchObject({ status: "realized", realizedOn: TODAY });
    const reopened = await useCases.setIdeaStatus(first.id, "open");
    expect(reopened).toMatchObject({ status: "open", realizedOn: null });
    const archived = await useCases.setIdeaStatus(first.id, "archived");
    expect(archived).toMatchObject({ status: "archived", realizedOn: null });

    const free = await ideas.createIdea({ text: "Libre" });
    const plain = await useCases.setIdeaStatus(free.id, "realized");
    expect(plain).toMatchObject({ status: "realized", realizedOn: null, projectId: null });
  });
});

describe("glance", () => {
  it("counts the open ideas and names the next one", async () => {
    const { useCases } = setup();
    expect(await useCases.projectIdeaGlance(LIVE_PROJECT_ID)).toEqual({ openCount: 0, next: null });
    const { first, third } = await addThree(useCases);
    await useCases.realizeIdea(first.id);
    await useCases.moveToTop(third.id);
    const glance = await useCases.projectIdeaGlance(LIVE_PROJECT_ID);
    expect(glance.openCount).toBe(2);
    expect(glance.next!.id).toBe(third.id);
    const all = await useCases.projectIdeaGlances();
    expect(all.get(LIVE_PROJECT_ID)).toEqual(glance);
    expect(all.has(OTHER_PROJECT_ID)).toBe(false);
  });
});

describe("isFreeIdea", () => {
  const live = new Set([LIVE_PROJECT_ID, ARCHIVED_PROJECT_ID]);
  it("is true without a project, or when the project is not live (orphans)", () => {
    expect(isFreeIdea(buildProjectIdea(), live)).toBe(true);
    expect(isFreeIdea(buildProjectIdea({ projectId: UNKNOWN_PROJECT_ID }), live)).toBe(true);
    expect(isFreeIdea(buildProjectIdea({ projectId: DELETED_PROJECT_ID }), live)).toBe(true);
  });
  it("is false for an idea of a live project, archived included", () => {
    expect(isFreeIdea(buildProjectIdea({ projectId: LIVE_PROJECT_ID }), live)).toBe(false);
    expect(isFreeIdea(buildProjectIdea({ projectId: ARCHIVED_PROJECT_ID }), live)).toBe(false);
  });
  it("reads the live projects from the store", async () => {
    const { useCases } = setup();
    expect([...(await useCases.liveProjectIds())].sort()).toEqual(
      [LIVE_PROJECT_ID, OTHER_PROJECT_ID, ARCHIVED_PROJECT_ID].sort(),
    );
  });
});

describe("deleting a project with its ideas", () => {
  it("soft-deletes the project and its live ideas, and the undo brings both back", async () => {
    const { useCases, items, projects, ideas } = setup();
    const { first, second } = await addThree(useCases);
    await useCases.realizeIdea(second.id, YESTERDAY);
    const alreadyDeleted = await useCases.addProjectIdea(LIVE_PROJECT_ID, "Déjà supprimée");
    await items.deleteItem(alreadyDeleted.id);
    const free = await ideas.createIdea({ text: "Libre" });

    const token = await useCases.deleteProjectWithIdeas(LIVE_PROJECT_ID);
    expect(token.ideaIds).toHaveLength(3);
    expect(await projects.getProject(LIVE_PROJECT_ID)).toBeUndefined();
    expect((await items.getItem(first.id))!.deletedAt).not.toBeNull();
    expect((await items.getItem(free.id))!.deletedAt).toBeNull();
    expect((await useCases.listProjectIdeas(LIVE_PROJECT_ID)).open).toEqual([]);

    await useCases.restoreProjectWithIdeas(token);
    expect(await projects.getProject(LIVE_PROJECT_ID)).toBeDefined();
    expect((await items.getItem(first.id))!.deletedAt).toBeNull();
    expect((await items.getItem(second.id))!).toMatchObject({
      status: "realized",
      realizedOn: YESTERDAY,
    });
    expect((await items.getItem(alreadyDeleted.id))!.deletedAt).not.toBeNull();
  });
});

describe("restoreDeletedProject (028 US4)", () => {
  it("brings back a project and the ideas its deletion took, on whichever device", async () => {
    const { useCases, items, projects } = setup();
    const { first, second } = await addThree(useCases);
    await items.deleteItem(second.id);
    await useCases.deleteProjectWithIdeas(LIVE_PROJECT_ID);
    await useCases.restoreDeletedProject(LIVE_PROJECT_ID);
    expect(await projects.getProject(LIVE_PROJECT_ID)).toBeDefined();
    expect((await items.getItem(first.id))!.deletedAt).toBeNull();
    expect((await items.getItem(second.id))!.deletedAt).not.toBeNull();
    // Already live: nothing more comes back.
    await useCases.restoreDeletedProject(LIVE_PROJECT_ID);
    expect((await items.getItem(second.id))!.deletedAt).not.toBeNull();
  });
});

describe("order is shared", () => {
  it("lists the open ideas by compareProjectIdeas", async () => {
    const { useCases } = setup();
    await addThree(useCases);
    const { open } = await useCases.listProjectIdeas(LIVE_PROJECT_ID);
    expect([...open].sort(compareProjectIdeas)).toEqual(open);
  });
});
