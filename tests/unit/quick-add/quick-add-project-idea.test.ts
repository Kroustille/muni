import { describe, expect, it, vi } from "vitest";

import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import {
  createQuickAddActions,
  QuickAddInputError,
} from "@/application/quick-add/quick-add-actions";
import {
  projectIdFromPath,
  quickAddChipFromPath,
} from "@/components/quick-add/item-type-from-path";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/** 024 T2421: the « Idée » chip's optional « Projet » (FR-003). */

const NOW = Date.parse("2026-12-17T09:00:00.000Z");
const PROJECT = "0000024a-0000-4000-8000-000000000001";

function setup(withProjects = true) {
  const repository = new InMemoryItemRepository();
  let counter = 0;
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000024-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => NOW,
  });
  const ideas = createIdeaUseCases({ items });
  const addProjectIdea = vi.fn(async (projectId: string, text: string) =>
    ideas.createIdea({ text, projectId, projectRank: "a0" }),
  );
  const actions = createQuickAddActions({
    items,
    catalog: { lookupIsbn: vi.fn(async () => null), movieDetail: vi.fn(async () => null) },
    ideas,
    projectIdeas: withProjects ? { addProjectIdea } : undefined,
    now: () => NOW,
  });
  return { repository, actions, addProjectIdea };
}

describe("addIdea with a project", () => {
  it("files the idea under the project, through the 024 use case (at the end of its ideas)", async () => {
    const { actions, addProjectIdea, repository } = setup();
    const added = await actions.addIdea("Export CSV\ndes lectures", { projectId: PROJECT });
    expect(addProjectIdea).toHaveBeenCalledWith(PROJECT, "Export CSV\ndes lectures");
    expect(added).toMatchObject({ target: "item", itemType: "idea", title: "Export CSV" });
    const stored = await repository.get(added.id);
    expect(stored).toMatchObject({ projectId: PROJECT, projectRank: "a0", status: "open" });
  });

  it("keeps 021's free idea without a project, or with the project cleared", async () => {
    const { actions, addProjectIdea, repository } = setup();
    const free = await actions.addIdea("Repeindre le banc");
    const cleared = await actions.addIdea("Changer la police", { projectId: null });
    expect(addProjectIdea).not.toHaveBeenCalled();
    expect((await repository.get(free.id))?.projectId ?? null).toBeNull();
    expect((await repository.get(cleared.id))?.projectId ?? null).toBeNull();
  });

  it("refuses a blank text, and a project when project ideas are not wired", async () => {
    const { actions } = setup();
    await expect(actions.addIdea("  \n ", { projectId: PROJECT })).rejects.toBeInstanceOf(
      QuickAddInputError,
    );
    const bare = setup(false);
    await expect(bare.actions.addIdea("Une idée", { projectId: PROJECT })).rejects.toMatchObject({
      code: "ideas_unavailable",
    });
  });
});

describe("the preset on a project page", () => {
  it("reads the project from `/projects/{id}` only", () => {
    expect(projectIdFromPath(`/projects/${PROJECT}`)).toBe(PROJECT);
    expect(projectIdFromPath(`/projects/${PROJECT}/`)).toBe(PROJECT);
    expect(projectIdFromPath("/projects")).toBeNull();
    expect(projectIdFromPath("/projects/")).toBeNull();
    expect(projectIdFromPath(`/projects/${PROJECT}/edit`)).toBeNull();
    expect(projectIdFromPath("/lists/ideas")).toBeNull();
  });

  it("keeps the chip rule: « Tout » on a project page", () => {
    expect(quickAddChipFromPath(`/projects/${PROJECT}`)).toBe("all");
  });
});
