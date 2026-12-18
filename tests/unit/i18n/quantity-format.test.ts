import { describe, expect, it } from "vitest";

import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";
import {
  formatQuantityFr,
  formatRowQuantityFr,
  spokenQuantityFr,
  stepLabelFr,
  unitChipLabel,
} from "@/i18n/format";

/** 025 FR-004, FR-024: quantities as the interface writes and says them. */

const NBSP = "\u00a0";
/** The thousands separator `Intl.NumberFormat("fr-FR")` writes (narrow no-break space). */
const GROUP = "\u202f";

const q = (hundredths: number, unit: QuantityUnit = "piece", note: string | null = null) =>
  ({ hundredths, unit, note }) satisfies ShoppingQuantity;

const EGGS = { id: "oeuf", forms: ["œuf", "œufs"], family: "piece" as const, lot: 6 };
const MILK = { id: "lait", forms: ["lait", "laits"], family: "liquid" as const };

describe("formatQuantityFr", () => {
  it("shows nothing at the default, précision or not", () => {
    expect(formatQuantityFr(q(100))).toBeNull();
    expect(formatQuantityFr(q(100, "piece", "bio"))).toBeNull();
  });

  it("shows a number alone from 2", () => {
    expect(formatQuantityFr(q(200))).toBe("2");
    expect(formatQuantityFr(q(300))).toBe("3");
    expect(formatQuantityFr(q(1200))).toBe("12");
  });

  it("shows every other unit even at 1, after a no-break space", () => {
    expect(formatQuantityFr(q(100, "l"))).toBe(`1${NBSP}L`);
    expect(formatQuantityFr(q(100, "kg"))).toBe(`1${NBSP}kg`);
    expect(formatQuantityFr(q(7500, "cl"))).toBe(`75${NBSP}cl`);
    expect(formatQuantityFr(q(25000, "ml"))).toBe(`250${NBSP}ml`);
  });

  it("writes a capital L, a decimal comma and no trailing zero", () => {
    expect(formatQuantityFr(q(150, "l"))).toBe(`1,5${NBSP}L`);
    expect(formatQuantityFr(q(25, "kg"))).toBe(`0,25${NBSP}kg`);
    expect(formatQuantityFr(q(250))).toBe("2,5");
  });

  it("groups thousands for display", () => {
    expect(formatQuantityFr(q(150_000, "g"))).toBe(`1${GROUP}500${NBSP}g`);
    expect(formatQuantityFr(q(999_900))).toBe(`9${GROUP}999`);
  });
});

describe("formatRowQuantityFr", () => {
  it("shows the lots to buy on a lot product counted by the piece", () => {
    expect(formatRowQuantityFr(q(700), 6)).toBe("2 boîtes de 6");
    expect(formatRowQuantityFr(q(1200), 6)).toBe("2 boîtes de 6");
    expect(formatRowQuantityFr(q(600), 6)).toBe("1 boîte de 6");
    expect(formatRowQuantityFr(q(200), 6)).toBe("1 boîte de 6");
  });

  it("falls back to the quantity elsewhere", () => {
    expect(formatRowQuantityFr(q(100), 6)).toBeNull();
    expect(formatRowQuantityFr(q(700), null)).toBe("7");
    expect(formatRowQuantityFr(q(200, "kg"), 6)).toBe(`2${NBSP}kg`);
    expect(formatRowQuantityFr(q(100), null)).toBeNull();
  });
});

describe("spokenQuantityFr", () => {
  it("says nothing at the default", () => {
    expect(spokenQuantityFr(q(100), null)).toBeNull();
    expect(spokenQuantityFr(q(100), EGGS)).toBeNull();
  });

  it("spells units out with real plurals", () => {
    expect(spokenQuantityFr(q(200, "kg"), null)).toBe("2 kilogrammes");
    expect(spokenQuantityFr(q(100, "l"), MILK)).toBe("1 litre");
    expect(spokenQuantityFr(q(150, "l"), MILK)).toBe("1,5 litre");
    expect(spokenQuantityFr(q(7500, "cl"), null)).toBe("75 centilitres");
    expect(spokenQuantityFr(q(100, "g"), null)).toBe("1 gramme");
    expect(spokenQuantityFr(q(25000, "ml"), null)).toBe("250 millilitres");
    expect(spokenQuantityFr(q(150_000, "g"), null)).toBe(`1${GROUP}500 grammes`);
  });

  it("says the exact count and the lots on a lot product", () => {
    expect(spokenQuantityFr(q(700), EGGS)).toBe("7 œufs, 2 boîtes de 6");
    expect(spokenQuantityFr(q(600), EGGS)).toBe("6 œufs, 1 boîte de 6");
  });

  it("says a number alone as a number elsewhere", () => {
    expect(spokenQuantityFr(q(300), null)).toBe("3");
    expect(spokenQuantityFr(q(300), MILK)).toBe("3");
    expect(spokenQuantityFr(q(200, "kg"), EGGS)).toBe("2 kilogrammes");
  });
});

describe("unitChipLabel", () => {
  it("labels each unit chip", () => {
    expect(unitChipLabel("piece")).toBe("à la pièce");
    expect(unitChipLabel("g")).toBe("g");
    expect(unitChipLabel("kg")).toBe("kg");
    expect(unitChipLabel("ml")).toBe("ml");
    expect(unitChipLabel("cl")).toBe("cl");
    expect(unitChipLabel("l")).toBe("L");
  });
});

describe("stepLabelFr", () => {
  it("names the step of the current unit", () => {
    expect(stepLabelFr(q(100, "l"), 1, null)).toBe(`Ajouter 0,5${NBSP}L`);
    expect(stepLabelFr(q(50_000, "g"), -1, null)).toBe(`Retirer 100${NBSP}g`);
    expect(stepLabelFr(q(200, "kg"), 1, null)).toBe(`Ajouter 0,5${NBSP}kg`);
    expect(stepLabelFr(q(3000, "cl"), -1, null)).toBe(`Retirer 10${NBSP}cl`);
    expect(stepLabelFr(q(300), 1, null)).toBe("Ajouter 1");
    expect(stepLabelFr(q(300), -1, null)).toBe("Retirer 1");
  });

  it("names the lot it goes to on a lot product counted by the piece", () => {
    expect(stepLabelFr(q(600), 1, 6)).toBe("Passer à 12");
    expect(stepLabelFr(q(700), 1, 6)).toBe("Passer à 12");
    expect(stepLabelFr(q(1200), -1, 6)).toBe("Passer à 6");
    expect(stepLabelFr(q(100), 1, 6)).toBe("Passer à 6");
  });

  it("names a whole lot when there is no lot to go to", () => {
    expect(stepLabelFr(q(600), -1, 6)).toBe("Retirer 6");
  });

  it("ignores the lot for a unit", () => {
    expect(stepLabelFr(q(100, "l"), 1, 6)).toBe(`Ajouter 0,5${NBSP}L`);
  });
});
