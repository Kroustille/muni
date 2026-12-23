import { describe, expect, it } from "vitest";

import { readIngredientLine } from "@/domain/ingredient-line";

describe("readIngredientLine", () => {
  it.each([
    ["250 g de farine", "250 g", "farine"],
    ["250g farine", "250g", "farine"],
    ["  50 cl   d'eau tiède ", "50 cl", "eau tiède"],
    ["1,5 L de lait", "1,5 L", "lait"],
    ["3 œufs", "3", "œufs"],
    ["1/2 citron", "1/2", "citron"],
    ["½ citron", "½", "citron"],
    ["2 à 3 gousses d'ail", "2 à 3", "gousses d'ail"],
    ["2 c. à soupe d'huile", "2", "c. à soupe d'huile"],
  ])("reads « %s »", (line, quantity, name) => {
    expect(readIngredientLine(line)).toEqual({ quantity, name });
  });

  it.each(["une pincée de sel", "Sel", "1 000 g de farine", "200 g", "3"])(
    "leaves « %s » whole in the name",
    (line) => {
      expect(readIngredientLine(line)).toEqual({ quantity: "", name: line });
    },
  );
});
