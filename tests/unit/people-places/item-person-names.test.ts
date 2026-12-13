import { describe, expect, it } from "vitest";

import { withPersonNames } from "@/application/people-places/item-person-names";
import { buildItem } from "./fixtures";

const CAMILLE = "9e750000-0000-4000-8000-0000000000c1";
const LEA = "9e750000-0000-4000-8000-0000000000c2";
const UNKNOWN = "9e750000-0000-4000-8000-0000000000c3";
const names = new Map([
  [CAMILLE, "Camille"],
  [LEA, "Léa"],
]);
const nameOf = (id: string) => names.get(id);

describe("withPersonNames (017 T1729: rows, hero, read view show the person's name)", () => {
  it("shows the recommender and the borrower by their person's name", () => {
    const item = buildItem({
      type: "book",
      recommendedByPersonId: CAMILLE,
      loanedToPersonId: LEA,
      loanedAt: "2026-11-08",
    });
    const shown = withPersonNames(item, nameOf);
    expect(shown.recommendedBy).toBe("Camille");
    expect(shown.loanedTo).toBe("Léa");
    expect(shown.loanedAt).toBe("2026-11-08");
  });

  it("keeps legacy text until it is reconciled, and the same object when nothing changes", () => {
    const legacy = buildItem({ type: "book", recommendedBy: "Papa" });
    expect(withPersonNames(legacy, nameOf)).toBe(legacy);
    expect(withPersonNames(legacy, nameOf).recommendedBy).toBe("Papa");
  });

  it("falls back to the legacy text while the person is not known on this device", () => {
    const item = buildItem({
      type: "movie",
      recommendedByPersonId: UNKNOWN,
      recommendedBy: "Camille",
    });
    expect(withPersonNames(item, nameOf).recommendedBy).toBe("Camille");
    const bare = buildItem({ type: "movie", recommendedByPersonId: UNKNOWN });
    expect(withPersonNames(bare, nameOf).recommendedBy).toBeNull();
  });
});
