import { describe, expect, it } from "vitest";
import {
  ALL_UNITS_ORDER,
  FAMILY_UNITS,
  QUANTITY_UNITS,
  UNIT_ALIASES,
  UNIT_STEP_HUNDREDTHS,
  UNIT_SYMBOL,
  isQuantityUnit,
  unitFromAlias,
} from "@/domain/units";

describe("units (025 FR-002)", () => {
  it("lists exactly number alone, g, kg, ml, cl and L", () => {
    expect(QUANTITY_UNITS).toEqual(["piece", "g", "kg", "ml", "cl", "l"]);
    expect(ALL_UNITS_ORDER).toEqual(["piece", "g", "kg", "ml", "cl", "l"]);
  });

  it("groups the units by family, in the order they are put forward", () => {
    expect(FAMILY_UNITS).toEqual({
      liquid: ["l", "cl", "ml"],
      weight: ["kg", "g"],
      piece: ["piece"],
    });
    const all = Object.values(FAMILY_UNITS).flat().sort();
    expect(all).toEqual([...QUANTITY_UNITS].sort());
  });

  it("steps by 1, 100 g, 0,5 kg, 50 ml, 10 cl and 0,5 L (FR-009)", () => {
    expect(UNIT_STEP_HUNDREDTHS).toEqual({
      piece: 100,
      g: 10_000,
      kg: 50,
      ml: 5_000,
      cl: 1_000,
      l: 50,
    });
  });

  it("writes the symbols with a capital L (decision 15)", () => {
    expect(UNIT_SYMBOL).toEqual({ g: "g", kg: "kg", ml: "ml", cl: "cl", l: "L" });
  });

  it("knows the usual spellings, case-insensitively", () => {
    const expected: Record<string, string> = {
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
    expect(UNIT_ALIASES).toEqual(expected);
    expect(unitFromAlias("KG")).toBe("kg");
    expect(unitFromAlias("L")).toBe("l");
    expect(unitFromAlias("Litres")).toBe("l");
    expect(unitFromAlias("paquet")).toBeNull();
    expect(unitFromAlias("piece")).toBeNull();
  });

  it("recognizes a stored unit", () => {
    expect(isQuantityUnit("kg")).toBe(true);
    expect(isQuantityUnit("piece")).toBe(true);
    expect(isQuantityUnit("L")).toBe(false);
    expect(isQuantityUnit(null)).toBe(false);
  });
});
