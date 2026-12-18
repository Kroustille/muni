import { formatHlc } from "@/domain/clock";
import { newItem, type Item } from "@/domain/item";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

/**
 * Shared 025 fixtures: shopping items in every quantity state, stamps from two devices and a
 * fixed clock. The structured fields (`quantityHundredths`, `quantityUnit`, `quantityNote`) are
 * added by the data-sync work (T2521); until then they ride on the item as extra keys, typed by
 * `ShoppingFixtureItem`.
 */

/** The fixed clock: 2026-12-18 09:00 UTC. */
export const FIXED_NOW_ISO = "2026-12-18T09:00:00.000Z";
export const FIXED_NOW_MS = Date.parse(FIXED_NOW_ISO);
export const fixedNow = (): number => FIXED_NOW_MS;

/** A fixed, valid item id (item ids are UUIDs). */
export function fixtureId(n: number): string {
  return `00000000-0000-4000-8025-${String(n).padStart(12, "0")}`;
}

export const DEVICE_A = "device-a";
export const DEVICE_B = "device-b";

/** An HLC stamp `minutesBefore` the fixed clock, from `deviceId`. */
export function stampAt(minutesBefore: number, deviceId: string = DEVICE_A, counter = 0): string {
  return formatHlc({ wallMs: FIXED_NOW_MS - minutesBefore * 60_000, counter, deviceId });
}

/** An ISO time `minutesBefore` the fixed clock. */
export function isoAt(minutesBefore: number): string {
  return new Date(FIXED_NOW_MS - minutesBefore * 60_000).toISOString();
}

export type StructuredQuantityFields = {
  quantityHundredths: number | null;
  quantityUnit: QuantityUnit | null;
  quantityNote: string | null;
};

export type ShoppingFixtureItem = Item & StructuredQuantityFields;

/** The four fields 025 always writes together with one stamp (plan D3). */
export const QUANTITY_GROUP_KEYS = [
  "quantityHundredths",
  "quantityUnit",
  "quantityNote",
  "quantity",
] as const;

export function groupStamps(stamp: string): Record<string, string> {
  return Object.fromEntries(QUANTITY_GROUP_KEYS.map((key) => [key, stamp]));
}

type ShoppingItemInput = {
  id: string;
  title: string;
  createdMinutesBefore?: number;
  quantity?: string | null;
  structured?: Partial<StructuredQuantityFields>;
  checked?: boolean;
  deleted?: boolean;
  fieldsUpdatedAt?: Record<string, string>;
};

export function shoppingItem(input: ShoppingItemInput): ShoppingFixtureItem {
  const base = newItem({
    id: input.id,
    type: "shopping",
    title: input.title,
    createdAt: isoAt(input.createdMinutesBefore ?? 120),
    quantity: input.quantity ?? null,
    checked: input.checked ?? false,
  });
  return {
    ...base,
    quantityHundredths: null,
    quantityUnit: null,
    quantityNote: null,
    ...input.structured,
    deletedAt: input.deleted ? isoAt(5) : null,
    fieldsUpdatedAt: { ...input.fieldsUpdatedAt },
  };
}

/** A fixture item and the quantity 025 reads from it (plan D5). */
export type ShoppingFixture = { item: ShoppingFixtureItem; expected: ShoppingQuantity };

/** « Kinder Bueno »: no quantity ever written; the default. */
export const DEFAULT_LINE: ShoppingFixture = {
  item: shoppingItem({ id: fixtureId(1), title: "Kinder Bueno", createdMinutesBefore: 200 }),
  expected: { hundredths: 100, unit: "piece", note: null },
};

/** « Lait »: written by 025 on device A, with the legacy text in step (plan D4). */
export const STRUCTURED_LINE: ShoppingFixture = {
  item: shoppingItem({
    id: fixtureId(3),
    title: "Lait",
    createdMinutesBefore: 190,
    quantity: "2\u00a0L",
    structured: { quantityHundredths: 200, quantityUnit: "l", quantityNote: null },
    fieldsUpdatedAt: groupStamps(stampAt(60, DEVICE_A)),
  }),
  expected: { hundredths: 200, unit: "l", note: null },
};

/** « Pommes · bio »: written by 025 on device B, with a précision. */
export const STRUCTURED_WITH_NOTE_LINE: ShoppingFixture = {
  item: shoppingItem({
    id: fixtureId(2),
    title: "Pommes",
    createdMinutesBefore: 180,
    quantity: "2\u00a0kg · bio",
    structured: { quantityHundredths: 200, quantityUnit: "kg", quantityNote: "bio" },
    fieldsUpdatedAt: groupStamps(stampAt(50, DEVICE_B)),
  }),
  expected: { hundredths: 200, unit: "kg", note: "bio" },
};

/** « Farine »: a pre-025 line, legacy text only. */
export const LEGACY_ONLY_LINE: ShoppingFixture = {
  item: shoppingItem({
    id: fixtureId(6),
    title: "Farine",
    createdMinutesBefore: 170,
    quantity: "500 g",
    fieldsUpdatedAt: { quantity: stampAt(100, DEVICE_B) },
  }),
  expected: { hundredths: 50_000, unit: "g", note: null },
};

/** « Tomates »: a pre-025 line whose text is kept as the précision. */
export const LEGACY_NOTE_LINE: ShoppingFixture = {
  item: shoppingItem({
    id: fixtureId(5),
    title: "Tomates",
    createdMinutesBefore: 165,
    quantity: "un peu",
    fieldsUpdatedAt: { quantity: stampAt(95, DEVICE_A) },
  }),
  expected: { hundredths: 100, unit: "piece", note: "un peu" },
};

/**
 * « Oranges »: structured by 025 on device A, then edited on device B by an older build, which
 * wrote only the legacy text, later. The text wins as a whole (US5-3).
 */
export const LEGACY_NEWER_LINE: ShoppingFixture = {
  item: shoppingItem({
    id: fixtureId(4),
    title: "Oranges",
    createdMinutesBefore: 160,
    quantity: "3 filets",
    structured: { quantityHundredths: 200, quantityUnit: "kg", quantityNote: null },
    fieldsUpdatedAt: {
      ...groupStamps(stampAt(40, DEVICE_A)),
      quantity: stampAt(30, DEVICE_B),
    },
  }),
  expected: { hundredths: 300, unit: "piece", note: "filets" },
};

/** « Beurre »: structured, then checked (in the Panier). */
export const CHECKED_LINE: ShoppingFixture = {
  item: shoppingItem({
    id: fixtureId(7),
    title: "Beurre",
    createdMinutesBefore: 150,
    quantity: "250\u00a0g",
    checked: true,
    structured: { quantityHundredths: 25_000, quantityUnit: "g", quantityNote: null },
    fieldsUpdatedAt: { ...groupStamps(stampAt(45, DEVICE_A)), checked: stampAt(20, DEVICE_B) },
  }),
  expected: { hundredths: 25_000, unit: "g", note: null },
};

/** « Lait d'avoine »: structured, then deleted (« Vider le panier »); it still feeds memory. */
export const DELETED_LINE: ShoppingFixture = {
  item: shoppingItem({
    id: fixtureId(8),
    title: "Lait d'avoine",
    createdMinutesBefore: 140,
    quantity: "1\u00a0L",
    checked: true,
    deleted: true,
    structured: { quantityHundredths: 100, quantityUnit: "l", quantityNote: null },
    fieldsUpdatedAt: {
      ...groupStamps(stampAt(35, DEVICE_B)),
      checked: stampAt(15, DEVICE_B),
      deletedAt: stampAt(5, DEVICE_B),
    },
  }),
  expected: { hundredths: 100, unit: "l", note: null },
};

/** « Œufs »: 7 eggs, a lot product (2 boxes of 6). */
export const EGGS_LINE: ShoppingFixture = {
  item: shoppingItem({
    id: fixtureId(9),
    title: "Œufs",
    createdMinutesBefore: 130,
    quantity: "7",
    structured: { quantityHundredths: 700, quantityUnit: "piece", quantityNote: null },
    fieldsUpdatedAt: groupStamps(stampAt(25, DEVICE_A)),
  }),
  expected: { hundredths: 700, unit: "piece", note: null },
};

export const SHOPPING_FIXTURES: readonly ShoppingFixture[] = [
  DEFAULT_LINE,
  STRUCTURED_LINE,
  STRUCTURED_WITH_NOTE_LINE,
  LEGACY_ONLY_LINE,
  LEGACY_NOTE_LINE,
  LEGACY_NEWER_LINE,
  CHECKED_LINE,
  DELETED_LINE,
  EGGS_LINE,
];
