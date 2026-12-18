import { describe, expect, it } from "vitest";
import { compareHlc } from "@/domain/clock";
import {
  DEFAULT_QUANTITY,
  QUANTITY_MAX_HUNDREDTHS,
  decimalText,
  type ShoppingQuantity,
} from "@/domain/shopping/quantity";
import {
  legacyQuantityText,
  readLegacyQuantity,
  readTypedProduct,
} from "@/domain/shopping/quantity-text";
import { QUANTITY_UNITS, UNIT_ALIASES } from "@/domain/units";
import { LEGACY_CORPUS, LEGACY_LONG_TEXT } from "./corpus/legacy";
import { TYPED_CORPUS } from "./corpus/typed";
import { SHOPPING_FIXTURES } from "./fixtures";
import { PROPERTY_RUNS, randomInt, randomPick, seededRandom } from "./seeded-random";

const NBSP = "\u00a0";

describe("readTypedProduct (025 FR-013, FR-014, SC-003)", () => {
  it("has a corpus of at least 60 entries covering every unit spelling", () => {
    expect(TYPED_CORPUS.length).toBeGreaterThanOrEqual(60);
    const texts = TYPED_CORPUS.map((entry) => entry.text.toLowerCase());
    for (const alias of Object.keys(UNIT_ALIASES)) {
      const spelled = texts.some((text) =>
        new RegExp(`\\d\\s?${alias}(\\s|$)`, "u").test(text.replace(/\s+/gu, " ")),
      );
      expect(spelled, alias).toBe(true);
    }
  });

  it.each(TYPED_CORPUS.map((entry) => [JSON.stringify(entry.text), entry] as const))(
    "reads %s",
    (_label, entry) => {
      expect(readTypedProduct(entry.text)).toEqual({
        name: entry.name,
        quantity: { hundredths: entry.hundredths, unit: entry.unit, note: null },
        read: entry.read,
      });
    },
  );

  it("reads only one quantity per entry", () => {
    expect(readTypedProduct("2 pommes 3 kg")).toEqual({
      name: "pommes 3 kg",
      quantity: { hundredths: 200, unit: "piece", note: null },
      read: true,
    });
  });
});

describe("readLegacyQuantity (025 FR-028, SC-006)", () => {
  it("has a corpus with the real-life texts of the task", () => {
    const texts = LEGACY_CORPUS.map((entry) => entry.text);
    for (const text of ["2", "1kg", "500 g", "1,5 L", "75cl", "2 paquets", "x3", "un peu"]) {
      expect(texts).toContain(text);
    }
    for (const text of ["le gros", "1/2", "0", "", "   ", null]) expect(texts).toContain(text);
    expect(LEGACY_LONG_TEXT).toHaveLength(120);
  });

  it.each(LEGACY_CORPUS.map((entry) => [JSON.stringify(entry.text), entry] as const))(
    "reads %s",
    (_label, entry) => {
      expect(readLegacyQuantity(entry.text)).toEqual(entry.expected);
    },
  );

  it("loses nothing: every word of the text is in the précision or was understood", () => {
    const understood = new Set([...Object.keys(UNIT_ALIASES), "x"]);
    for (const { text } of LEGACY_CORPUS) {
      if (text === null) continue;
      const quantity = readLegacyQuantity(text);
      const note = quantity.note ?? "";
      for (const word of text.match(/\p{L}+|\d+(?:[.,]\d+)?|%|\//gu) ?? []) {
        const theNumber = word.replace(".", ",") === decimalText(quantity.hundredths);
        const kept = note.includes(word) || understood.has(word.toLowerCase()) || theNumber;
        expect(kept, `${text} → ${word}`).toBe(true);
      }
      if (quantity.note === null && quantity.hundredths === 100 && quantity.unit === "piece") {
        expect(text.trim(), "only « 1 » or nothing reads as the default").toMatch(/^(1)?$/u);
      }
    }
  });
});

describe("legacyQuantityText (plan D4)", () => {
  it.each<[ShoppingQuantity, string | null]>([
    [DEFAULT_QUANTITY, null],
    [{ hundredths: 300, unit: "piece", note: null }, "3"],
    [{ hundredths: 200, unit: "kg", note: null }, `2${NBSP}kg`],
    [{ hundredths: 100, unit: "l", note: null }, `1${NBSP}L`],
    [{ hundredths: 150, unit: "l", note: "le moins cher" }, `1,5${NBSP}L · le moins cher`],
    [{ hundredths: 7_500, unit: "cl", note: null }, `75${NBSP}cl`],
    [{ hundredths: 25, unit: "kg", note: null }, `0,25${NBSP}kg`],
    [{ hundredths: 150_000, unit: "g", note: null }, `1500${NBSP}g`],
    [{ hundredths: 25_000, unit: "ml", note: null }, `250${NBSP}ml`],
    [{ hundredths: 100, unit: "piece", note: "bio" }, "1 · bio"],
    [{ hundredths: 100, unit: "piece", note: "2 paquets" }, "1 · 2 paquets"],
    [{ hundredths: 200, unit: "piece", note: "paquets" }, "2 · paquets"],
    [{ hundredths: 100, unit: "piece", note: "   " }, null],
  ])("writes %o as %o", (quantity, text) => {
    expect(legacyQuantityText(quantity)).toBe(text);
  });

  it("round-trips through readLegacyQuantity for every valid quantity (property)", () => {
    const random = seededRandom(2_514);
    const notes = [
      null,
      "bio",
      "le moins cher",
      "2 paquets",
      "1/2",
      "0",
      "· pointé",
      "x3",
      "kg",
      "500 g",
      "marque  X",
      "% de MG",
      "Œufs plein air",
    ];
    for (let run = 0; run < PROPERTY_RUNS; run += 1) {
      const quantity: ShoppingQuantity = {
        hundredths:
          random() < 0.3
            ? 100
            : randomInt(random, 1, random() < 0.5 ? 1_000 : QUANTITY_MAX_HUNDREDTHS),
        unit: randomPick(random, QUANTITY_UNITS),
        note: randomPick(random, notes),
      };
      expect(readLegacyQuantity(legacyQuantityText(quantity)), JSON.stringify(quantity)).toEqual(
        quantity,
      );
    }
  });

  it("keeps the shared fixtures' legacy texts in step with their quantity", () => {
    for (const { item, expected } of SHOPPING_FIXTURES) {
      const { quantityHundredths, quantityUnit, quantityNote, fieldsUpdatedAt } = item;
      const groupStamp = fieldsUpdatedAt.quantityHundredths;
      const textStamp = fieldsUpdatedAt.quantity;
      const structuredWins =
        groupStamp !== undefined &&
        (textStamp === undefined || compareHlc(groupStamp, textStamp) >= 0);
      if (structuredWins && quantityHundredths !== null && quantityUnit !== null) {
        const structured = {
          hundredths: quantityHundredths,
          unit: quantityUnit,
          note: quantityNote,
        };
        expect(structured, item.title).toEqual(expected);
        expect(item.quantity, item.title).toBe(legacyQuantityText(structured));
      } else {
        expect(readLegacyQuantity(item.quantity), item.title).toEqual(expected);
      }
    }
  });
});
