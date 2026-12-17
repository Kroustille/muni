import { projectHref } from "@/components/code-projects/code-projects-format";
import { libraryEntryForItemType } from "@/components/nav-config";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";

export type DetailBackTarget = { href: string; label: string };

/** The idea's project as looked up on this device (`project` null: none, deleted or unknown). */
export type IdeaProjectLookup = {
  project: { id: string; name: string } | null;
  /** The lookup for the item's current project has completed. */
  resolved: boolean;
};

/**
 * Where an item's read view goes back to. A project idea goes back to its project's page, named
 * (024 follow-up), archived projects included; a free or orphan idea (its project gone here) and
 * every other item go back to their typed list. Null while a project idea's project is still being
 * read, so the wrong link never flashes.
 */
export function detailBackTarget(item: Item, lookup: IdeaProjectLookup): DetailBackTarget | null {
  const projectId = item.type === "idea" ? (item.projectId ?? null) : null;
  if (projectId !== null) {
    if (!lookup.resolved) return null;
    if (lookup.project !== null) {
      if (lookup.project.id !== projectId) return null;
      return { href: projectHref(projectId), label: lookup.project.name };
    }
  }
  const list = libraryEntryForItemType(item.type);
  return { href: list.href, label: t(list.labelKey) };
}
