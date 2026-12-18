import { describe, expect, it } from "vitest";
import {
  DEFAULT_QUANTITY,
  PRECISION_MAX_LENGTH,
  QUANTITY_MAX_HUNDREDTHS,
  addQuantities,
  decimalText,
  isDefaultQuantity,
  lotsToBuy,
  parseNumberInput,
  sameUnit,
  stepQuantity,
  type ShoppingQuantity,
} from "@/domain/shopping/quantity";
import { QUANTITY_UNITS, type QuantityUnit } from "@/domain/units";
import { PROPERTY_RUNS, randomInt, randomPick, seededRandom } from "./seeded-random";

const q = (hundredths: number, unit: QuantityUnit = "piece", note: string | null = null) => ({
  hundredths,
  unit,
  note,
});

describe("the default quantity (025 FR-001, decision 11)", () => {
  it("is 1, number alone, without précision", () => {
    expect(DEFAULT_QUANTITY).toEqual({ hundredths: 100, unit: "piece", note: null });
    expect(QUANTITY_MAX_HUNDREDTHS).toBe(999_900);
    expect(PRECISION_MAX_LENGTH).toBe(80);
  });

  it("is recognized whatever the précision", () => {
    expect(isDefaultQuantity(DEFAULT_QUANTITY)).toBe(true);
    expect(isDefaultQuantity(q(100, "piece", "bio"))).toBe(true);
    expect(isDefaultQuantity(q(100, "l"))).toBe(false);
    expect(isDefaultQuantity(q(200))).toBe(false);
    expect(isDefaultQuantity(q(50))).toBe(false);
  });

  it("shares its unit with a number alone", () => {
    expect(sameUnit(DEFAULT_QUANTITY, q(300))).toBe(true);
    expect(sameUnit(q(200, "l"), q(100, "l", "bio"))).toBe(true);
    expect(sameUnit(q(500, "g"), q(100, "kg"))).toBe(false);
  });
});

describe("decimalText (FR-004)", () => {
  it.each([
    [150, "1,5"],
    [25, "0,25"],
    [5, "0,05"],
    [110, "1,1"],
    [100, "1"],
    [50_000, "500"],
    [150_000, "1500"],
    [999_900, "9999"],
  ])("writes %i hundredths as « %s »", (hundredths, text) => {
    expect(decimalText(hundredths)).toBe(text);
  });
});

describe("parseNumberInput (FR-003)", () => {
  it.each([
    ["1,5", 150],
    ["1.5", 150],
    [" 3 ", 300],
    ["1,50", 150],
    [",5", 50],
    ["0,25", 25],
    ["9999", 999_900],
    ["0,01", 1],
    ["007", 700],
    ["1 500", 150_000],
    ["1\u00a0500", 150_000],
  ])("reads « %s » as %i hundredths", (text, hundredths) => {
    expect(parseNumberInput(text)).toEqual({ ok: true, hundredths });
  });

  it.each([
    ["", "empty"],
    ["   ", "empty"],
    ["abc", "invalid"],
    ["1/2", "invalid"],
    ["-1", "invalid"],
    ["1,", "invalid"],
    ["1e3", "invalid"],
    ["1,5 kg", "invalid"],
    ["1 5", "invalid"],
    ["1,5,5", "invalid"],
    ["0", "range"],
    ["0,00", "range"],
    ["10000", "range"],
    ["10 000", "range"],
    ["9999,5", "range"],
    ["99999999999999999999", "range"],
    ["1,555", "decimals"],
    ["0,001", "decimals"],
  ])("refuses « %s » (%s)", (text, reason) => {
    expect(parseNumberInput(text)).toEqual({ ok: false, reason });
  });
});

describe("addQuantities (FR-006)", () => {
  it("adds two quantities of the same unit", () => {
    expect(addQuantities(q(200, "l"), q(100, "l"))).toEqual(q(300, "l"));
    expect(addQuantities(DEFAULT_QUANTITY, DEFAULT_QUANTITY)).toEqual(q(200));
  });

  it("is exact: 0,1 + 0,2 kg is 0,3 kg", () => {
    const sum = addQuantities(q(10, "kg"), q(20, "kg"));
    expect(sum).toEqual(q(30, "kg"));
    expect(decimalText(sum!.hundredths)).toBe("0,3");
  });

  it("keeps the first précision, or takes the second one", () => {
    expect(addQuantities(q(200, "l", "bio"), q(100, "l"))?.note).toBe("bio");
    expect(addQuantities(q(200, "l"), q(100, "l", "bio"))?.note).toBe("bio");
    expect(addQuantities(q(200, "l", "bio"), q(100, "l", "bio"))?.note).toBe("bio");
  });

  it("never converts: different units do not add up (FR-005)", () => {
    expect(addQuantities(q(50_000, "g"), q(100, "kg"))).toBeNull();
    expect(addQuantities(q(200), q(50_000, "g"))).toBeNull();
  });

  it("is null above 9999, and reaches 9999 exactly", () => {
    expect(addQuantities(q(999_800), q(100))).toEqual(q(999_900));
    expect(addQuantities(q(999_900), q(1))).toBeNull();
    expect(addQuantities(q(500_000, "l"), q(500_000, "l"))).toBeNull();
  });

  it("is the exact integer sum for random hundredths (property)", () => {
    const random = seededRandom(2_501);
    for (let run = 0; run < PROPERTY_RUNS; run += 1) {
      const unit = randomPick(random, QUANTITY_UNITS);
      const a = randomInt(random, 1, QUANTITY_MAX_HUNDREDTHS);
      const b = randomInt(random, 1, QUANTITY_MAX_HUNDREDTHS);
      const sum = addQuantities(q(a, unit), q(b, unit));
      if (a + b > QUANTITY_MAX_HUNDREDTHS) expect(sum).toBeNull();
      else {
        expect(sum).toEqual(q(a + b, unit));
        expect(Number.isInteger(sum!.hundredths)).toBe(true);
      }
    }
  });
});

describe("stepQuantity (FR-009)", () => {
  it.each<[ShoppingQuantity, 1 | -1, ShoppingQuantity | null]>([
    [q(200), 1, q(300)],
    [q(200), -1, q(100)],
    [DEFAULT_QUANTITY, 1, q(200)],
    [DEFAULT_QUANTITY, -1, null],
    [q(50), -1, null],
    [q(50_000, "g"), 1, q(60_000, "g")],
    [q(50_000, "g"), -1, q(40_000, "g")],
    [q(10_000, "g"), -1, null],
    [q(100, "kg"), 1, q(150, "kg")],
    [q(50, "kg"), -1, null],
    [q(25_000, "ml"), 1, q(30_000, "ml")],
    [q(5_000, "ml"), -1, null],
    [q(7_500, "cl"), 1, q(8_500, "cl")],
    [q(1_000, "cl"), -1, null],
    [q(200, "l"), 1, q(250, "l")],
    [q(50, "l"), -1, null],
    [q(30, "l"), -1, null],
    [q(999_900), 1, null],
    [q(999_900, "l"), 1, null],
    [q(999_900, "l"), -1, q(999_850, "l")],
  ])("steps %o by %i to %o", (from, direction, to) => {
    expect(stepQuantity(from, direction, null)).toEqual(to);
  });

  it("keeps the unit and the précision", () => {
    expect(stepQuantity(q(200, "l", "bio"), 1, null)).toEqual(q(250, "l", "bio"));
  });

  describe("on a lot product (decision 24)", () => {
    it.each<[number, 1 | -1, number | null]>([
      [100, 1, 600],
      [600, 1, 1_200],
      [700, 1, 1_200],
      [1_200, 1, 1_800],
      [150, 1, 600],
      [700, -1, 600],
      [1_200, -1, 600],
      [1_300, -1, 1_200],
      [600, -1, null],
      [500, -1, null],
      [100, -1, null],
      [999_600, 1, null],
    ])("steps %i eggs by %i to %o", (from, direction, to) => {
      expect(stepQuantity(q(from), direction, 6)).toEqual(to === null ? null : q(to));
    });

    it("steps by the unit when a unit is set", () => {
      expect(stepQuantity(q(50_000, "g"), 1, 6)).toEqual(q(60_000, "g"));
      expect(stepQuantity(q(100, "kg"), -1, 6)).toEqual(q(50, "kg"));
    });
  });
});

describe("lotsToBuy (decision 19)", () => {
  it.each<[ShoppingQuantity, number | null, number | null]>([
    [q(700), 6, 2],
    [q(1_200), 6, 2],
    [q(1_300), 6, 3],
    [q(200), 6, 1],
    [q(600), 6, 1],
    [q(150), 6, 1],
    [DEFAULT_QUANTITY, 6, null],
    [q(50), 6, null],
    [q(50_000, "g"), 6, null],
    [q(700), null, null],
  ])("buys %o with lot %o as %o lots", (quantity, lot, lots) => {
    expect(lotsToBuy(quantity, lot)).toBe(lots);
  });
});
