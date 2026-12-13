import type { LinkEdge, LinkEdgeSource, LinkedSummary } from "@/application/links/link-view";
import type { Unsubscribe } from "@/application/ports/memories-growth-repositories";
import type { Achievement } from "@/domain/achievement";
import type { Item } from "@/domain/item";
import type { NamedEntity } from "@/domain/named-entity";

/**
 * 017's edge sources for 016's link view (research R4): an item owns its people and places
 * (\`links\`, « Conseillé par », « Prêté à »), a réalisation its people and places. Only live
 * owners count; targets stay whatever they are (a deleted person shows « supprimé »).
 */

type Store<T> = { list(): Promise<T[]>; subscribe(listener: () => void): Unsubscribe };

export function itemPeopleEdges(items: readonly Item[]): LinkEdge[] {
  const edges: LinkEdge[] = [];
  for (const item of items) {
    if (item.deletedAt !== null) continue;
    const from = { kind: "item" as const, id: item.id };
    for (const link of item.links ?? []) {
      edges.push({ from, to: { kind: link.kind, id: link.id }, role: "linked" });
    }
    if (item.recommendedByPersonId !== null) {
      edges.push({
        from,
        to: { kind: "person", id: item.recommendedByPersonId },
        role: "recommended_by",
      });
    }
    if (item.loanedToPersonId !== null) {
      edges.push({
        from,
        to: { kind: "person", id: item.loanedToPersonId },
        role: "loaned_to",
        since: item.loanedAt,
      });
    }
  }
  return edges;
}

/** Réalisations: only their people and places, so item pages do not change (data-model). */
export function achievementLinkEdges(achievements: readonly Achievement[]): LinkEdge[] {
  return achievements
    .filter((achievement) => achievement.deletedAt === null)
    .flatMap((achievement) =>
      achievement.links
        .filter((link) => link.kind === "person" || link.kind === "place")
        .map((link) => ({
          from: { kind: "achievement" as const, id: achievement.id },
          to: { kind: link.kind, id: link.id },
          role: "linked" as const,
        })),
    );
}

export function itemEdgeSource(store: Store<Item>): LinkEdgeSource {
  return {
    edges: async () => itemPeopleEdges(await store.list()),
    subscribe: (listener) => store.subscribe(listener),
  };
}

export function achievementEdgeSource(store: Store<Achievement>): LinkEdgeSource {
  return {
    edges: async () => achievementLinkEdges(await store.list()),
    subscribe: (listener) => store.subscribe(listener),
  };
}

/** A person or place as a Liés row; a tombstone keeps its name, marked deleted. */
export function entitySummary(entity: NamedEntity): LinkedSummary {
  return {
    title: entity.name,
    date: null,
    excerpt: entity.note,
    itemType: null,
    ...(entity.deletedAt !== null ? { deleted: true as const } : {}),
  };
}

export function achievementSummary(achievement: Achievement): LinkedSummary {
  return {
    title: achievement.title,
    date: achievement.earnedOn,
    excerpt: null,
    itemType: null,
  };
}
