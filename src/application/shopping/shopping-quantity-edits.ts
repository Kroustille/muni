import type { ItemUseCases } from "@/application/items";
import type { Item } from "@/domain/item";
import {
  shoppingQuantityOf,
  shoppingQuantityPatch,
  shoppingQuantityStamp,
} from "@/domain/shopping/item-quantity";
import { findProduct, unitChoice } from "@/domain/shopping/product-lookup";
import { productNameKey } from "@/domain/shopping/product-name";
import {
  DEFAULT_QUANTITY,
  parseNumberInput,
  PRECISION_MAX_LENGTH,
  stepQuantity,
  type ShoppingQuantity,
} from "@/domain/shopping/quantity";
import { rememberedUnits } from "@/domain/shopping/unit-memory";
import type { QuantityUnit } from "@/domain/units";

/*
 * 025 US4 (plan § Release 2 — application): the fiche's quantity edits. Each edit reads the line as
 * it is now and writes the whole quantity group at once (`shoppingQuantityPatch`; `items.ts`
 * stamps the four fields with one stamp, D3). Edits run one after the other, so two quick taps on
 * + both count.
 */

export type ShoppingNumberResult =
  { ok: true; item: Item } | { ok: false; reason: "invalid" | "range" | "decimals" };

export type ShoppingPrecisionResult = { ok: true; item: Item } | { ok: false; reason: "tooLong" };

export type ShoppingUnitChoice = {
  putForward: QuantityUnit[];
  others: QuantityUnit[];
  lot: number | null;
};

export type ShoppingQuantityEdits = {
  setShoppingQuantity(id: string, q: ShoppingQuantity): Promise<Item>;
  /** One − / + step (FR-009); null when that button is disabled, and nothing is written. */
  stepShoppingQuantity(id: string, direction: 1 | -1): Promise<Item | null>;
  /** Another unit, the number kept as it is (FR-005). */
  setShoppingUnit(id: string, unit: QuantityUnit): Promise<Item>;
  /** The typed number (« 1,5 » or « 1.5 »); an empty field is the default (US4-2). */
  setShoppingNumber(id: string, text: string): Promise<ShoppingNumberResult>;
  /** The précision, trimmed; a blank one clears it; at most 80 characters typed (D10). */
  setShoppingPrecision(id: string, text: string): Promise<ShoppingPrecisionResult>;
  /**
   * The unit chips of a line (FR-008, FR-010): the unit other lines of that name last used
   * (deleted ones included), the product's family, then the rest. The line itself is left out of
   * the memory, so its chips do not move while the owner changes its unit.
   */
  unitChoiceFor(item: Item): Promise<ShoppingUnitChoice>;
};

export type ShoppingQuantityEditsDeps = {
  items: Pick<ItemUseCases, "getItem" | "updateItem">;
  /** Every shopping item, deleted ones included where the store keeps them (plan D7). */
  listShopping(): Promise<readonly Item[]>;
};

const sameQuantity = (a: ShoppingQuantity, b: ShoppingQuantity): boolean =>
  a.hundredths === b.hundredths && a.unit === b.unit && (a.note ?? null) === (b.note ?? null);

export function createShoppingQuantityEdits({
  items,
  listShopping,
}: ShoppingQuantityEditsDeps): ShoppingQuantityEdits {
  let queue: Promise<unknown> = Promise.resolve();

  /** Runs `task` after every edit already asked for, on the line as it then is. */
  function serially<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  }

  async function shoppingLine(id: string): Promise<Item> {
    const item = await items.getItem(id);
    if (item === undefined || item.deletedAt !== null) throw new Error(`No shopping item ${id}`);
    if (item.type !== "shopping") throw new Error(`Item ${id} is not a shopping item`);
    return item;
  }

  /** Writes `next` over the line's quantity, or nothing when it is the same. */
  async function write(item: Item, next: ShoppingQuantity): Promise<Item> {
    if (sameQuantity(shoppingQuantityOf(item), next)) return item;
    return items.updateItem(item.id, shoppingQuantityPatch(next));
  }

  function edit(id: string, next: (current: ShoppingQuantity, item: Item) => ShoppingQuantity) {
    return serially(async () => {
      const item = await shoppingLine(id);
      return write(item, next(shoppingQuantityOf(item), item));
    });
  }

  return {
    setShoppingQuantity: (id, q) => edit(id, () => q),

    stepShoppingQuantity: (id, direction) =>
      serially(async () => {
        const item = await shoppingLine(id);
        const lot = findProduct(item.title)?.lot ?? null;
        const next = stepQuantity(shoppingQuantityOf(item), direction, lot);
        return next === null ? null : write(item, next);
      }),

    setShoppingUnit: (id, unit) => edit(id, (current) => ({ ...current, unit })),

    setShoppingNumber: (id, text) =>
      serially(async (): Promise<ShoppingNumberResult> => {
        const parsed = parseNumberInput(text);
        const item = await shoppingLine(id);
        const current = shoppingQuantityOf(item);
        if (parsed.ok) {
          return {
            ok: true,
            item: await write(item, { ...current, hundredths: parsed.hundredths }),
          };
        }
        if (parsed.reason === "empty") {
          return { ok: true, item: await write(item, { ...DEFAULT_QUANTITY, note: current.note }) };
        }
        return { ok: false, reason: parsed.reason };
      }),

    setShoppingPrecision: (id, text) =>
      serially(async (): Promise<ShoppingPrecisionResult> => {
        const item = await shoppingLine(id);
        const current = shoppingQuantityOf(item);
        const note = text.trim() || null;
        // An unchanged précision is no edit, even a pre-025 one longer than the input bound (D10).
        if (note === current.note) return { ok: true, item };
        if (note !== null && note.length > PRECISION_MAX_LENGTH) {
          return { ok: false, reason: "tooLong" };
        }
        return { ok: true, item: await write(item, { ...current, note }) };
      }),

    async unitChoiceFor(item) {
      const others = (await listShopping()).filter((line) => line.id !== item.id);
      const memory = rememberedUnits(
        others.map((line) => ({
          name: line.title,
          quantity: shoppingQuantityOf(line),
          stamp: shoppingQuantityStamp(line),
          createdAt: line.createdAt,
        })),
      );
      return unitChoice({
        name: item.title,
        remembered: memory.get(productNameKey(item.title)) ?? null,
        current: shoppingQuantityOf(item).unit,
      });
    },
  };
}
