import type { Item } from "@/domain/item";

/**
 * An item as the screens show it (017 FR-006): « Conseillé par » and « Prêté à » read their
 * person's current name, so a rename shows everywhere at once. The legacy text stays until the
 * reconcile clears it, and stands in while the person has not reached this device yet.
 */
export function withPersonNames(item: Item, nameOf: (id: string) => string | undefined): Item {
  const recommender =
    item.recommendedByPersonId !== null ? nameOf(item.recommendedByPersonId) : undefined;
  const borrower = item.loanedToPersonId !== null ? nameOf(item.loanedToPersonId) : undefined;
  if (recommender === undefined && borrower === undefined) return item;
  return {
    ...item,
    recommendedBy: recommender ?? item.recommendedBy,
    loanedTo: borrower ?? item.loanedTo,
  };
}
