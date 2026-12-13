import type { ItemType } from "@/domain/item";
import type { SouvenirLink } from "@/domain/souvenir";

/**
 * What a souvenir link points to (015 data-model R3): an item (any type but shopping), a
 * fitness workout or a plant. Targets live in other sync channels, so a link may dangle
 * (target deleted, or not synced yet); it then renders « Élément supprimé » and stays removable.
 */

type Target = { title: string; deletedAt: string | null };

/** A person or place (017) as a link shows it: merges followed, a tombstone keeps its name. */
type NamedTarget = { id: string; name: string; deletedAt: string | null };

/** Read-only lookups over the local stores of the linkable domains. */
export type SouvenirLinkTargets = {
  getItem(id: string): Promise<(Target & { type: ItemType }) | undefined>;
  getWorkout?(id: string): Promise<Target | undefined>;
  getPlant?(id: string): Promise<Target | undefined>;
  /** Projets de code (020): the project's name is its title. */
  getCodeProject?(id: string): Promise<{ name: string; deletedAt: string | null } | undefined>;
  /** People and places (017): `id` is the entity the link resolves to after merges. */
  getPerson?(id: string): Promise<NamedTarget | undefined>;
  getPlace?(id: string): Promise<NamedTarget | undefined>;
};

/** Domain of a resolved target, for its chip colour and icon. */
export type SouvenirLinkTargetType =
  Exclude<ItemType, "shopping"> | "fitness_workout" | "plant" | "code_project" | "person" | "place";

export type ResolvedSouvenirLink =
  | {
      link: SouvenirLink;
      state: "present";
      title: string;
      targetType: SouvenirLinkTargetType;
      /** People and places: the entity shown once merges are followed (017). */
      targetId?: string;
      /** A deleted person or place: « Camille · supprimé », still removable (017 FR-017). */
      deleted?: true;
    }
  | { link: SouvenirLink; state: "missing" };

/** False for shopping items; unknown targets are allowed (they may not be synced yet). */
export async function isLinkableTarget(
  link: SouvenirLink,
  targets: Pick<SouvenirLinkTargets, "getItem">,
): Promise<boolean> {
  if (link.kind !== "item") return true;
  const item = await targets.getItem(link.id);
  return item?.type !== "shopping";
}

async function resolveOne(
  link: SouvenirLink,
  targets: SouvenirLinkTargets,
): Promise<ResolvedSouvenirLink> {
  const missing: ResolvedSouvenirLink = { link, state: "missing" };
  if (link.kind === "item") {
    const item = await targets.getItem(link.id);
    if (item === undefined || item.deletedAt !== null || item.type === "shopping") return missing;
    return { link, state: "present", title: item.title, targetType: item.type };
  }
  if (link.kind === "code_project") {
    const project = await targets.getCodeProject?.(link.id);
    if (project === undefined || project.deletedAt !== null) return missing;
    return { link, state: "present", title: project.name, targetType: "code_project" };
  }
  if (link.kind === "person" || link.kind === "place") {
    const entity = await (link.kind === "person" ? targets.getPerson : targets.getPlace)?.(link.id);
    if (entity === undefined) return missing;
    return {
      link,
      state: "present",
      title: entity.name,
      targetType: link.kind,
      targetId: entity.id,
      ...(entity.deletedAt !== null ? { deleted: true as const } : {}),
    };
  }
  const lookup = link.kind === "plant" ? targets.getPlant : targets.getWorkout;
  const target = await lookup?.(link.id);
  if (target === undefined || target.deletedAt !== null) return missing;
  return { link, state: "present", title: target.title, targetType: link.kind };
}

/** Resolves each link to its target's title and domain, in the souvenir's order. */
export function resolveSouvenirLinks(
  links: readonly SouvenirLink[],
  targets: SouvenirLinkTargets,
): Promise<ResolvedSouvenirLink[]> {
  return Promise.all(links.map((link) => resolveOne(link, targets)));
}
