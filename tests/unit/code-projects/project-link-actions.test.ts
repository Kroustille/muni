import { describe, expect, it } from "vitest";

import { createProjectLinkActions } from "@/application/code-projects/project-link-actions";
import { createCodeProjectUseCases } from "@/application/code-projects/project-use-cases";
import { CODE_PROJECT_LINKS_MAX, type CodeProject } from "@/domain/code-project";
import { newItem, type Item, type ItemType } from "@/domain/item";
import {
  OTHER_PROJECT_ID,
  PROJECT_ID,
  buildProject,
  memoryCodeProjectStores,
  memoryMeta,
} from "./fixtures";

const itemId = (n: number) => `a7d10000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function setup(projects: CodeProject[], items: { n: number; type: ItemType }[] = []) {
  const stores = memoryCodeProjectStores({ projects });
  const byId = new Map<string, Item>(
    items.map(({ n, type }) => [
      itemId(n),
      newItem({
        id: itemId(n),
        type,
        title: `Item ${n}`,
        createdAt: "2026-12-01T10:00:00.000Z",
        ...(type === "idea" ? { notes: "Une idée" } : {}),
      }),
    ]),
  );
  let next = 0;
  const useCases = createCodeProjectUseCases({
    stores,
    meta: memoryMeta(),
    idGenerator: { newId: () => `cccccccc-0000-4000-8000-${String(++next).padStart(12, "0")}` },
    now: () => Date.parse("2026-12-10T20:00:00.000Z"),
    today: () => "2026-12-10",
  });
  const actions = createProjectLinkActions({
    projects: useCases,
    items: { get: async (id) => byId.get(id) },
  });
  const linksOf = async (id: string) =>
    ((await useCases.getProject(id))?.links ?? []).map((link) => link.id);
  return { actions, useCases, linksOf };
}

describe("project link actions (020 data-model § canonical owner)", () => {
  it("from the project: its item links become the picked items, in order", async () => {
    const { actions, linksOf } = setup(
      [buildProject({ links: [{ kind: "item", id: itemId(1) }] })],
      [
        { n: 1, type: "book" },
        { n: 2, type: "movie" },
        { n: 3, type: "recipe" },
      ],
    );
    await actions.setProjectItems(PROJECT_ID, [itemId(2), itemId(3), itemId(2)]);
    expect(await linksOf(PROJECT_ID)).toEqual([itemId(2), itemId(3)]);
    await actions.setProjectItems(PROJECT_ID, []);
    expect(await linksOf(PROJECT_ID)).toEqual([]);
  });

  it("from an item: the picked projects gain the item, the unpicked ones lose it", async () => {
    const { actions, linksOf } = setup(
      [
        buildProject({ links: [{ kind: "item", id: itemId(1) }] }),
        buildProject({ id: OTHER_PROJECT_ID, name: "Budget" }),
      ],
      [{ n: 1, type: "book" }],
    );
    await actions.applyItemProjects(itemId(1), [PROJECT_ID], [OTHER_PROJECT_ID]);
    expect(await linksOf(PROJECT_ID)).toEqual([]);
    expect(await linksOf(OTHER_PROJECT_ID)).toEqual([itemId(1)]);
    // Linking again changes nothing (no duplicate).
    await actions.applyItemProjects(itemId(1), [], [OTHER_PROJECT_ID]);
    expect(await linksOf(OTHER_PROJECT_ID)).toEqual([itemId(1)]);
  });

  it("refuses shopping and idea items, and more than 20 links", async () => {
    const items = Array.from({ length: 22 }, (_, index) => ({
      n: index + 1,
      type: "book" as ItemType,
    }));
    const { actions, linksOf } = setup(
      [buildProject()],
      [...items, { n: 30, type: "shopping" }, { n: 31, type: "idea" }],
    );
    await expect(actions.setProjectItems(PROJECT_ID, [itemId(30)])).rejects.toMatchObject({
      code: "invalid_link",
    });
    await expect(actions.setProjectItems(PROJECT_ID, [itemId(31)])).rejects.toMatchObject({
      code: "invalid_link",
    });
    await expect(
      actions.setProjectItems(
        PROJECT_ID,
        items.map(({ n }) => itemId(n)),
      ),
    ).rejects.toMatchObject({ code: "too_many_links" });
    expect(CODE_PROJECT_LINKS_MAX).toBe(20);
    expect(await linksOf(PROJECT_ID)).toEqual([]);
  });
});
