import { describe, expect, it, vi } from "vitest";

import {
  createFinishDayTyping,
  selectedFinishChip,
  typedFinishDay,
  type SaveOn,
} from "@/components/items/finish-date-choice-logic";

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

describe("the day typed in « Une autre date »", () => {
  function typing(saveOn: SaveOn, stored = "") {
    const save = vi.fn<(day: string) => void>();
    const day = createFinishDayTyping({
      saveOn,
      todayKey: () => "2026-12-22",
      storedDay: () => stored,
      save,
    });
    return { day, saved: () => save.mock.calls.map(([value]) => value) };
  }
  /** What an iPhone sends while its wheels turn. */
  const turn = (day: ReturnType<typeof typing>["day"]) => {
    for (const input of ["2026-12-20", "2026-03-20", "2019-03-20", "2019-03-12"]) day.type(input);
  };

  it("in quick add, saves each real day at once", () => {
    const { day, saved } = typing("change");
    turn(day);
    day.type("0002-03-12");
    expect(saved()).toEqual(["2026-12-20", "2026-03-20", "2019-03-20", "2019-03-12"]);
    expect(day.leave()).toBe("nothing_typed");
    expect(saved()).toHaveLength(4);
  });

  it("on the page, only leaving saves, once", () => {
    const { day, saved } = typing("leave");
    turn(day);
    expect(saved()).toEqual([]);
    expect(day.pending).toBe(true);
    expect(day.leave()).toBe("saved");
    expect(day.leave()).toBe("nothing_typed");
    expect(saved()).toEqual(["2019-03-12"]);
    expect(day.pending).toBe(false);
  });

  it("writes nothing for the stored day, an emptied field, or another answer chosen", () => {
    const { day, saved } = typing("leave", "2019-03-12");
    day.type("2019-03-13");
    day.type("2019-03-12");
    expect(day.leave()).toBe("saved");
    day.type("");
    expect(day.leave()).toBe("emptied");
    day.type("2020-01-01");
    day.forget();
    expect(day.leave()).toBe("nothing_typed");
    expect(saved()).toEqual([]);
  });

  it("keeps a day it refuses, until it is corrected", () => {
    const { day, saved } = typing("leave");
    for (const refused of ["2026-12-23", "0219-03-12"]) {
      day.type(refused);
      expect(day.leave(), refused).toBe("refused");
      expect(day.pending).toBe(true);
    }
    day.type("2019-03-12");
    expect(day.leave()).toBe("saved");
    expect(saved()).toEqual(["2019-03-12"]);
  });
});
