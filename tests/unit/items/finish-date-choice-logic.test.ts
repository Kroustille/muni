import { describe, expect, it } from "vitest";

import { selectedFinishChip, typedFinishDay } from "@/components/items/finish-date-choice-logic";

describe("« Terminé quand ? » chips", () => {
  it("selects the stored answer, or « Une autre date » while a day is being picked", () => {
    expect(selectedFinishChip({ kind: "today" }, false)).toBe("today");
    expect(selectedFinishChip({ kind: "date", date: "2019-03-12" }, false)).toBe("other");
    expect(selectedFinishChip({ kind: "unknown" }, false)).toBe("unknown");
    expect(selectedFinishChip({ kind: "today" }, true)).toBe("other");
    expect(selectedFinishChip(null, false)).toBeNull();
  });

  it("saves a typed day only once it is a real day up to today", () => {
    expect(typedFinishDay("2019-03-12", "2026-12-10")).toEqual({ kind: "ok", date: "2019-03-12" });
    expect(typedFinishDay("2026-12-10", "2026-12-10")).toEqual({ kind: "ok", date: "2026-12-10" });
    expect(typedFinishDay("2026-12-11", "2026-12-10")).toEqual({ kind: "future" });
    expect(typedFinishDay("0002-03-12", "2026-12-10")).toEqual({ kind: "incomplete" });
    expect(typedFinishDay("", "2026-12-10")).toEqual({ kind: "incomplete" });
  });
});
