import type { ItemUseCases } from "@/application/items";
import type { Unsubscribe } from "@/application/ports/item-repository";
import type { Item } from "@/domain/item";
import { shoppingQuantityPatch } from "@/domain/shopping/item-quantity";
import { productNameKey } from "@/domain/shopping/product-name";
import { unitChoice } from "@/domain/shopping/product-lookup";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import { readTypedProduct } from "@/domain/shopping/quantity-text";
import {
  decideShoppingAdd,
  type ShoppingAddDecision,
} from "@/domain/shopping/shopping-add-decision";
import type { QuantityUnit } from "@/domain/units";

import { shoppingAddContextOf, type ShoppingAddContext } from "./shopping-lines";

export type { ShoppingAddContext } from "./shopping-lines";

/** What the « Ajouter aux courses » row shows before the add (025 FR-015, FR-020). */
export type ShoppingAddPreview = {
  /** The name as typed, without the quantity read from it. */
  name: string;
  /** The quantity the add will write: the pinned one, else the reading's. */
  quantity: ShoppingQuantity;
  /** Whether a quantity was read from the text (FR-013), or the whole text is the name. */
  read: boolean;
  units: { putForward: QuantityUnit[]; others: QuantityUnit[] };
  lot: number | null;
  /** The row's hint only: the add decides again on fresh data. */
  decision: ShoppingAddDecision;
};

/** What « Annuler » writes back after a merge or a revive: the line exactly as before (FR-020). */
export type ShoppingUndo = { itemId: string; checked: boolean; quantity: ShoppingQuantity };

export type ShoppingAddResult = {
  outcome: "created" | "merged" | "revived";
  item: Item;
  /** The line's quantity after the add (« Lait : 3 L au total »). */
  total: ShoppingQuantity;
  /** Null after a create: there is nothing to restore. */
  undo: ShoppingUndo | null;
};

export type ShoppingAddDeps = {
  items: Pick<ItemUseCases, "createItem" | "updateItem">;
  /** Every shopping item, deleted ones included (the remembered unit, plan D7). */
  listShopping(): Promise<readonly Item[]>;
  /** Item writes, local or synced: the cached context is rebuilt after one. */
  subscribe?(listener: () => void): Unsubscribe;
};

export type ShoppingAddUseCases = {
  /** The live lines and the remembered units, cached until the next item write. */
  loadShoppingAddContext(): Promise<ShoppingAddContext>;
  previewShoppingAdd(
    ctx: ShoppingAddContext,
    text: string,
    pinned?: ShoppingQuantity | null,
  ): ShoppingAddPreview;
  /** Creates, merges or revives (FR-017–019) in one write, decided on the items as they are now. */
  addShoppingProduct(input: {
    name: string;
    quantity: ShoppingQuantity;
  }): Promise<ShoppingAddResult>;
  undoShoppingAdd(undo: ShoppingUndo): Promise<void>;
  /** Item writes: the context to load again. */
  subscribe(listener: () => void): Unsubscribe;
};

/**
 * The row's reading of the field (025 US1, synchronous so the units show with the keystroke,
 * SC-002): the name and quantity typed (or the pinned quantity, FR-015), the units in the order
 * of FR-008 (the remembered unit, the family's, the typed unit), and what the add would do.
 */
export function previewShoppingAdd(
  ctx: ShoppingAddContext,
  text: string,
  pinned: ShoppingQuantity | null = null,
): ShoppingAddPreview {
  const reading = readTypedProduct(text);
  const quantity = pinned ?? reading.quantity;
  const choice = unitChoice({
    name: reading.name,
    remembered: ctx.memory.get(productNameKey(reading.name)) ?? null,
    // The chips stay put while − / + and the chips change the pinned quantity.
    current: reading.read ? reading.quantity.unit : null,
  });
  return {
    name: reading.name,
    quantity,
    read: reading.read,
    units: { putForward: choice.putForward, others: choice.others },
    lot: choice.lot,
    decision: decideShoppingAdd(ctx.lines, { name: reading.name, quantity }),
  };
}

export function createShoppingAdd({
  items,
  listShopping,
  subscribe = () => () => undefined,
}: ShoppingAddDeps): ShoppingAddUseCases {
  let cached: Promise<ShoppingAddContext> | null = null;
  let watching = false;

  const freshContext = async (): Promise<ShoppingAddContext> =>
    shoppingAddContextOf(await listShopping());

  function loadShoppingAddContext(): Promise<ShoppingAddContext> {
    if (!watching) {
      watching = true;
      subscribe(() => {
        cached = null;
      });
    }
    if (cached === null) {
      const loading = freshContext();
      cached = loading;
      loading.catch(() => {
        if (cached === loading) cached = null;
      });
    }
    return cached;
  }

  // One add at a time: each reads the lines the previous one wrote, so two quick adds merge.
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  async function add(input: {
    name: string;
    quantity: ShoppingQuantity;
  }): Promise<ShoppingAddResult> {
    const { lines } = await freshContext();
    const decision = decideShoppingAdd(lines, input);
    cached = null;
    switch (decision.kind) {
      case "create": {
        const item = await items.createItem(
          "shopping",
          input.name,
          shoppingQuantityPatch(input.quantity),
        );
        return { outcome: "created", item, total: input.quantity, undo: null };
      }
      case "merge": {
        const item = await items.updateItem(decision.line.id, shoppingQuantityPatch(decision.next));
        return {
          outcome: "merged",
          item,
          total: decision.next,
          undo: { itemId: decision.line.id, checked: false, quantity: decision.line.quantity },
        };
      }
      case "revive": {
        const item = await items.updateItem(decision.line.id, {
          checked: false,
          ...shoppingQuantityPatch(decision.next),
        });
        return {
          outcome: "revived",
          item,
          total: decision.next,
          undo: { itemId: decision.line.id, checked: true, quantity: decision.line.quantity },
        };
      }
    }
  }

  return {
    loadShoppingAddContext,
    previewShoppingAdd,
    addShoppingProduct: (input) => serialized(() => add(input)),
    undoShoppingAdd: (undo) =>
      serialized(async () => {
        cached = null;
        await items.updateItem(undo.itemId, {
          checked: undo.checked,
          ...shoppingQuantityPatch(undo.quantity),
        });
      }),
    // The cache goes first, so a listener that loads again reads the write.
    subscribe: (listener) =>
      subscribe(() => {
        cached = null;
        listener();
      }),
  };
}
