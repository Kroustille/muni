/**
 * The unit vocabulary (025 FR-002): number alone (« à la pièce »), g, kg, ml, cl and L. It lives
 * apart from shopping so recipe ingredients can reuse it next. Nothing ever converts between
 * units (FR-005).
 */
export const QUANTITY_UNITS = ["piece", "g", "kg", "ml", "cl", "l"] as const;

export type QuantityUnit = (typeof QUANTITY_UNITS)[number];

/** What a product is counted in: a liquid (L, cl, ml), by weight (kg, g) or by the piece. */
export type UnitFamily = "liquid" | "weight" | "piece";

/** Each family's units, in the order they are put forward. */
export const FAMILY_UNITS: Record<UnitFamily, readonly QuantityUnit[]> = {
  liquid: ["l", "cl", "ml"],
  weight: ["kg", "g"],
  piece: ["piece"],
};

/** Every unit, in the order an unknown product offers them: number alone first. */
export const ALL_UNITS_ORDER: readonly QuantityUnit[] = QUANTITY_UNITS;

/** The − / + step of each unit, in hundredths (FR-009): 1, 100 g, 0,5 kg, 50 ml, 10 cl, 0,5 L. */
export const UNIT_STEP_HUNDREDTHS: Record<QuantityUnit, number> = {
  piece: 100,
  g: 10_000,
  kg: 50,
  ml: 5_000,
  cl: 1_000,
  l: 50,
};

/** How a unit is written after its number (decision 15): fixed symbols, never translated. */
export const UNIT_SYMBOL: Record<Exclude<QuantityUnit, "piece">, string> = {
  g: "g",
  kg: "kg",
  ml: "ml",
  cl: "cl",
  l: "L",
};

/** The spellings a typed or pre-025 text may use for a unit, in lower case (FR-013). */
export const UNIT_ALIASES: Readonly<Record<string, Exclude<QuantityUnit, "piece">>> = {
  g: "g",
  gr: "g",
  gramme: "g",
  grammes: "g",
  kg: "kg",
  kilo: "kg",
  kilos: "kg",
  kilogramme: "kg",
  kilogrammes: "kg",
  ml: "ml",
  millilitre: "ml",
  millilitres: "ml",
  cl: "cl",
  centilitre: "cl",
  centilitres: "cl",
  l: "l",
  litre: "l",
  litres: "l",
};

/** The unit a spelling stands for, whatever its case, or null when it is not a unit. */
export function unitFromAlias(text: string): Exclude<QuantityUnit, "piece"> | null {
  const key = text.toLowerCase();
  return Object.hasOwn(UNIT_ALIASES, key) ? UNIT_ALIASES[key] : null;
}

export function isQuantityUnit(value: unknown): value is QuantityUnit {
  return typeof value === "string" && (QUANTITY_UNITS as readonly string[]).includes(value);
}
