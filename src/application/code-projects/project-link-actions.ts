import type { CodeProject, CodeProjectLink } from "@/domain/code-project";
import { CodeProjectError } from "@/domain/code-project";
import type { ItemType } from "@/domain/item";
import { diffSelection } from "@/application/links/souvenir-link-actions";

/**
 * Writes of the links a project owns (020 data-model § canonical owner): project → item, made
 * from the project page or from the item. Souvenir ↔ project links live on the souvenir and go
 * through the souvenir link actions.
 */
export type ProjectLinkActions = {
  /** From the project page: its item links become `itemIds` (order kept, duplicates dropped). */
  setProjectItems(projectId: string, itemIds: readonly string[]): Promise<void>;
  /** From an item: projects in `after` but not `before` gain it, the others lose it. */
  applyItemProjects(
    itemId: string,
    before: readonly string[],
    after: readonly string[],
  ): Promise<void>;
};

/** Courses and ideas are never linked (015 R3, 021 FR-064). */
const UNLINKABLE: readonly ItemType[] = ["shopping", "idea"];

export function createProjectLinkActions(deps: {
  projects: {
    getProject(id: string): Promise<CodeProject | undefined>;
    setProjectLinks(id: string, links: readonly CodeProjectLink[]): Promise<CodeProject>;
  };
  items: { get(id: string): Promise<{ type: ItemType } | undefined> };
}): ProjectLinkActions {
  async function linkable(itemId: string): Promise<void> {
    const item = await deps.items.get(itemId);
    // An item not synced yet may still be linked; a course or an idea never.
    if (item !== undefined && UNLINKABLE.includes(item.type)) {
      throw new CodeProjectError("invalid_link");
    }
  }

  async function project(id: string): Promise<CodeProject> {
    const found = await deps.projects.getProject(id);
    if (found === undefined) throw new CodeProjectError("not_found");
    return found;
  }

  return {
    async setProjectItems(projectId, itemIds) {
      const current = await project(projectId);
      const ids = [...new Set(itemIds)];
      for (const id of ids) await linkable(id);
      // Links of other kinds (017's people and places) stay as they are.
      const others = current.links.filter((link) => link.kind !== "item");
      await deps.projects.setProjectLinks(projectId, [
        ...others,
        ...ids.map((id) => ({ kind: "item" as const, id })),
      ]);
    },

    async applyItemProjects(itemId, before, after) {
      await linkable(itemId);
      const { added, removed } = diffSelection(before, after);
      for (const id of added) {
        const current = await project(id);
        if (current.links.some((link) => link.kind === "item" && link.id === itemId)) continue;
        await deps.projects.setProjectLinks(id, [...current.links, { kind: "item", id: itemId }]);
      }
      for (const id of removed) {
        const current = await project(id);
        const kept = current.links.filter((link) => !(link.kind === "item" && link.id === itemId));
        if (kept.length !== current.links.length) await deps.projects.setProjectLinks(id, kept);
      }
    },
  };
}
