import { describe, expect, it } from "vitest";

import { CARD_CHIPS_MAX, cardChips } from "@/components/memories/souvenir-format";
import { tPlural } from "@/i18n";

/** 017 ui-routes: fil de vie and Ce jour-là cards show three chips, then « +2 ». */
describe("card chips", () => {
  it("shows every chip up to three", () => {
    expect(cardChips(["a", "b", "c"])).toEqual({ shown: ["a", "b", "c"], more: 0 });
    expect(cardChips([])).toEqual({ shown: [], more: 0 });
  });

  it("shows three, then counts the rest", () => {
    expect(CARD_CHIPS_MAX).toBe(3);
    expect(cardChips(["a", "b", "c", "d", "e"])).toEqual({ shown: ["a", "b", "c"], more: 2 });
  });

  it("names the hidden chips for screen readers, with plurals", () => {
    expect(tPlural("memories.links.more", 1)).toBe("1 autre lien");
    expect(tPlural("memories.links.more", 2)).toBe("2 autres liens");
  });
});
