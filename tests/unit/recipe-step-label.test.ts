import { describe, expect, it } from "vitest";

import { recipeStepLabel } from "@/components/fields/labels";

describe("recipeStepLabel", () => {
  it("numbers each step in the singular", () => {
    expect([0, 1, 9].map(recipeStepLabel)).toEqual(["Étape 1", "Étape 2", "Étape 10"]);
  });
});
