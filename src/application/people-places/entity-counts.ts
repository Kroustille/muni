import type { Item } from "@/domain/item";
import type { Souvenir } from "@/domain/souvenir";

/** What a person or place row says under its name (« 3 souvenirs · 2 conseils · 1 prêt »). */
export type EntityCounts = {
  souvenirs: number;
  /** Items this person recommended (« Conseillé par »). */
  recommended: number;
  /** Books lent to this person (« Prêté à »). */
  loans: number;
  /** Items linked simply (`links`). */
  links: number;
};

export const NO_COUNTS: EntityCounts = { souvenirs: 0, recommended: 0, loans: 0, links: 0 };

/**
 * Counts per `kind:id` over one snapshot of the live souvenirs and items, merged references
 * credited to their survivor (FR-015). One pass, so a list of hundreds of people stays fast.
 */
export function entityCounts(input: {
  souvenirs: readonly Souvenir[];
  items: readonly Item[];
  /** The survivor of an id (merges followed). */
  canonical: (id: string) => string;
}): Map<string, EntityCounts> {
  const counts = new Map<string, EntityCounts>();
  const bump = (kind: string, id: string, field: keyof EntityCounts) => {
    const key = `${kind}:${input.canonical(id)}`;
    const current = counts.get(key) ?? { ...NO_COUNTS };
    current[field] += 1;
    counts.set(key, current);
  };

  for (const souvenir of input.souvenirs) {
    if (souvenir.deletedAt !== null) continue;
    for (const link of souvenir.links) {
      if (link.kind === "person" || link.kind === "place") bump(link.kind, link.id, "souvenirs");
    }
  }
  for (const item of input.items) {
    if (item.deletedAt !== null) continue;
    if (item.recommendedByPersonId !== null) {
      bump("person", item.recommendedByPersonId, "recommended");
    }
    if (item.loanedToPersonId !== null) bump("person", item.loanedToPersonId, "loans");
    for (const link of item.links ?? []) bump(link.kind, link.id, "links");
  }
  return counts;
}
