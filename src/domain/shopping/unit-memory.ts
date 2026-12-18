import { parseHlc, type Hlc } from "../clock";
import { QUANTITY_UNITS, type QuantityUnit } from "../units";
import { productNameKey } from "./product-name";
import { isDefaultQuantity, type ShoppingQuantity } from "./quantity";

/**
 * When something happened on a shopping line: its HLC stamp, or its `createdAt` when it has no
 * (readable) stamp, as a wall time with no counter. Comparable across both.
 */
export function stampOrCreatedAt(stamp: string | undefined, createdAt: string): Hlc {
  if (stamp !== undefined) {
    try {
      return parseHlc(stamp);
    } catch {
      // A malformed stamp falls back to createdAt.
    }
  }
  const wallMs = Date.parse(createdAt);
  return { wallMs: Number.isNaN(wallMs) ? 0 : wallMs, counter: 0, deviceId: "" };
}

/** HLC order: wall time, then counter, then device id. */
export function compareMoments(a: Hlc, b: Hlc): number {
  if (a.wallMs !== b.wallMs) return a.wallMs < b.wallMs ? -1 : 1;
  if (a.counter !== b.counter) return a.counter < b.counter ? -1 : 1;
  if (a.deviceId === b.deviceId) return 0;
  return a.deviceId < b.deviceId ? -1 : 1;
}

/** One shopping item (live or deleted), as the remembered unit reads it. */
export type UnitMemoryEntry = {
  name: string;
  quantity: ShoppingQuantity;
  /** The quantity group's stamp. */
  stamp: string | undefined;
  createdAt: string;
};

/**
 * The unit last used per product name (025 FR-010, plan D7): for each `productNameKey`, the unit
 * of the entry with a non-default quantity whose stamp is the latest (`createdAt` when it has
 * none). Derived from the items, so it syncs with them and survives « Vider le panier » (deleted
 * items count). An add at the default never erases it.
 */
export function rememberedUnits(
  entries: readonly UnitMemoryEntry[],
): ReadonlyMap<string, QuantityUnit> {
  const latest = new Map<string, { at: Hlc; unit: QuantityUnit }>();
  for (const entry of entries) {
    if (isDefaultQuantity(entry.quantity)) continue;
    const key = productNameKey(entry.name);
    if (key === "") continue;
    const at = stampOrCreatedAt(entry.stamp, entry.createdAt);
    const current = latest.get(key);
    const order = current ? compareMoments(at, current.at) : 1;
    // Equal moments: a fixed unit order keeps the result independent of the entries' order.
    const wins =
      order > 0 ||
      (order === 0 &&
        current !== undefined &&
        QUANTITY_UNITS.indexOf(entry.quantity.unit) > QUANTITY_UNITS.indexOf(current.unit));
    if (wins) latest.set(key, { at, unit: entry.quantity.unit });
  }
  return new Map([...latest].map(([key, { unit }]) => [key, unit]));
}
