import type { LinkRole } from "@/application/links/link-view";
import type { SouvenirLinkActions } from "@/application/links/souvenir-link-actions";
import { diffSelection } from "@/application/links/souvenir-link-actions";
import type { ItemUseCases } from "@/application/items";
import {
  ITEM_LINKS_MAX,
  RECOMMENDER_ITEM_TYPES,
  type ItemEntityLink,
  type ItemEntityLinkKind,
} from "@/domain/entity-link";
import type { Item, ItemPatch, ItemType } from "@/domain/item";

/**
 * Write side of 017's links (data-model § Canonical owner): an item stores its people and places
 * (simple links, « Conseillé par », « Prêté à »), a souvenir its own. Picked on either side, the
 * link is written on its owner.
 */

/** A person or place in the picker, with the role it holds on an item (« Lien simple » default). */
export type PickedEntity = {
  ref: { kind: ItemEntityLinkKind; id: string };
  role: LinkRole;
};

const holdsRecommender = (type: ItemType): boolean =>
  (RECOMMENDER_ITEM_TYPES as readonly ItemType[]).includes(type);
const holdsLoan = (type: ItemType): boolean => type === "book";

const sameRef = (a: PickedEntity["ref"], b: PickedEntity["ref"]): boolean =>
  a.kind === b.kind && a.id === b.id;

/** The item's people and places as the picker starts: role holders first, each once. */
export function itemPeopleSelection(item: Item): PickedEntity[] {
  const selection: PickedEntity[] = [];
  const add = (entry: PickedEntity) => {
    if (!selection.some((existing) => sameRef(existing.ref, entry.ref))) selection.push(entry);
  };
  if (item.recommendedByPersonId !== null) {
    add({ ref: { kind: "person", id: item.recommendedByPersonId }, role: "recommended_by" });
  }
  if (item.loanedToPersonId !== null) {
    add({ ref: { kind: "person", id: item.loanedToPersonId }, role: "loaned_to" });
  }
  for (const link of item.links ?? []) add({ ref: link, role: "linked" });
  return selection;
}

/**
 * Gives \`role\` to \`personId\`; a role is held by one person at a time, so its previous holder
 * goes back to « Lien simple » (research R6: moved visibly in the sheet, no confirmation).
 */
export function moveRole(
  selection: readonly PickedEntity[],
  personId: string,
  role: LinkRole,
): PickedEntity[] {
  return selection.map((entry) => {
    if (entry.ref.kind === "person" && entry.ref.id === personId) return { ...entry, role };
    if (role !== "linked" && entry.role === role) return { ...entry, role: "linked" };
    return entry;
  });
}

/**
 * The item fields a picker selection asks for. Roles a type does not hold fall back to simple
 * links; a new borrower is lent the book today, the same borrower keeps the loan day. Fields
 * the item cannot hold are left out, and the item use cases write only what changed.
 */
export function itemPeoplePatch(
  item: Item,
  selection: readonly PickedEntity[],
  today: string,
): ItemPatch {
  let recommender: string | null = null;
  let borrower: string | null = null;
  const links: ItemEntityLink[] = [];
  for (const { ref, role } of selection) {
    if (ref.kind === "person" && role === "recommended_by" && holdsRecommender(item.type)) {
      recommender = ref.id;
    } else if (ref.kind === "person" && role === "loaned_to" && holdsLoan(item.type)) {
      borrower = ref.id;
    } else if (!links.some((link) => sameRef(link, ref))) {
      links.push({ kind: ref.kind, id: ref.id });
    }
  }
  if (links.length > ITEM_LINKS_MAX) {
    throw new Error(`an item links at most ${ITEM_LINKS_MAX} people and places`);
  }

  const patch: ItemPatch = { links: links.length === 0 ? null : links };
  if (holdsRecommender(item.type)) {
    patch.recommendedByPersonId = recommender;
    patch.recommendedBy = null;
  }
  if (holdsLoan(item.type)) {
    patch.loanedToPersonId = borrower;
    patch.loanedTo = null;
    patch.loanedAt =
      borrower === null
        ? null
        : borrower === item.loanedToPersonId && item.loanedAt !== null
          ? item.loanedAt
          : today;
  }
  return patch;
}

/** The item without any reference to \`ref\` (simple link and roles). */
function withoutEntity(item: Item, ref: PickedEntity["ref"]): PickedEntity[] {
  return itemPeopleSelection(item).filter((entry) => !sameRef(entry.ref, ref));
}

export type PeopleLinkActions = {
  /** « Terminé » on an item's picker: its people and places, with their roles. */
  applyItemPeople(itemId: string, selection: readonly PickedEntity[]): Promise<Item>;
  /** « Terminé » on a person or place page: items gain it as a simple link, or lose it entirely. */
  applyEntityItems(
    entity: PickedEntity["ref"],
    before: readonly string[],
    after: readonly string[],
  ): Promise<void>;
  /** Same for souvenirs, written on the souvenir (015 use cases). */
  applyEntitySouvenirs(
    entity: PickedEntity["ref"],
    before: readonly string[],
    after: readonly string[],
  ): Promise<void>;
};

export function createPeopleLinkActions(deps: {
  items: Pick<ItemUseCases, "getItem" | "updateItem">;
  souvenirs: Pick<SouvenirLinkActions, "linkSouvenir" | "unlinkSouvenir">;
  /** Today's calendar day, the loan day of a new borrower. */
  today: () => string;
}): PeopleLinkActions {
  async function requireItem(id: string): Promise<Item> {
    const item = await deps.items.getItem(id);
    if (item === undefined) throw new Error(`item ${id} not found`);
    return item;
  }

  async function writeSelection(item: Item, selection: readonly PickedEntity[]): Promise<Item> {
    return deps.items.updateItem(item.id, itemPeoplePatch(item, selection, deps.today()));
  }

  return {
    async applyItemPeople(itemId, selection) {
      return writeSelection(await requireItem(itemId), selection);
    },

    async applyEntityItems(entity, before, after) {
      const { added, removed } = diffSelection(before, after);
      for (const id of added) {
        const item = await requireItem(id);
        const current = itemPeopleSelection(item);
        if (current.some((entry) => sameRef(entry.ref, entity))) continue;
        await writeSelection(item, [...current, { ref: entity, role: "linked" }]);
      }
      for (const id of removed) {
        const item = await deps.items.getItem(id);
        if (item === undefined) continue;
        await writeSelection(item, withoutEntity(item, entity));
      }
    },

    async applyEntitySouvenirs(entity, before, after) {
      const { added, removed } = diffSelection(before, after);
      const link = { kind: entity.kind, id: entity.id };
      for (const id of added) await deps.souvenirs.linkSouvenir(id, link);
      for (const id of removed) await deps.souvenirs.unlinkSouvenir(id, link);
    },
  };
}
