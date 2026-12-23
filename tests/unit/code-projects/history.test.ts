import { describe, expect, it } from "vitest";

import {
  type HistoryDay,
  HISTORY_PAGE,
  dayLabelKind,
  progressSummary,
  projectHistory,
} from "@/application/code-projects/history";
import {
  historyDayLabel,
  historyMonthLabel,
  progressSummaryText,
} from "@/components/code-projects/code-projects-format";
import { PROJECT_ID, buildHistory, buildProgress, daysBack } from "./fixtures";

const TODAY = "2026-12-10";

describe("projectHistory", () => {
  it("groups live days by month, newest first", async () => {
    const rows = [
      ...(await buildHistory(PROJECT_ID, ["2026-11-28", "2026-12-02", "2026-12-10", "2025-12-24"])),
      await buildProgress({ progressOn: "2026-12-05", deletedAt: "2026-12-06T09:00:00.000Z" }),
    ];
    const history = projectHistory(rows, HISTORY_PAGE);
    expect(history.months.map((month) => month.month)).toEqual(["2026-12", "2026-11", "2025-12"]);
    expect(history.months[0]?.days.map((row) => row.progressOn)).toEqual([
      "2026-12-10",
      "2026-12-02",
    ]);
    expect(history).toMatchObject({ shown: 4, total: 4, hasMore: false });
  });

  it("shows 60 days at a time, then « Voir plus »", async () => {
    const rows = await buildHistory(PROJECT_ID, daysBack(TODAY, 130));
    const first = projectHistory(rows, HISTORY_PAGE);
    expect(HISTORY_PAGE).toBe(60);
    expect(first).toMatchObject({ shown: 60, total: 130, hasMore: true });
    expect(first.months.flatMap((month) => month.days)).toHaveLength(60);
    expect(first.months[0]?.days[0]?.progressOn).toBe(TODAY);
    const all = projectHistory(rows, 3 * HISTORY_PAGE);
    expect(all).toMatchObject({ shown: 130, hasMore: false });
  });
});

describe("days kept on screen (028 US4)", () => {
  it("stay at their place, uncounted, until they count again", async () => {
    const [today, before] = await buildHistory(PROJECT_ID, ["2026-12-10", "2026-12-08"]);
    const typed: HistoryDay = {
      id: "typed",
      progressOn: "2026-12-09",
      note: "avant",
      progress: null,
      ideas: [],
    };
    const held = projectHistory([today!, before!], 60, [], [typed]);
    expect(held.months[0]!.days.map((day) => day.progressOn)).toEqual([
      "2026-12-10",
      "2026-12-09",
      "2026-12-08",
    ]);
    expect(held.total).toBe(2);
    const back = await buildProgress({ progressOn: "2026-12-09", note: "après" });
    const again = projectHistory([today!, back, before!], 60, [], [typed]);
    expect(again.months[0]!.days.map(({ note }) => note)).toEqual([null, "après", null]);
    expect(projectHistory([], 60, [], [typed])).toMatchObject({ total: 0, shown: 1 });
  });
});

describe("day labels", () => {
  it("reads « aujourd'hui », « hier », the weekday this year and the short date before", () => {
    expect(dayLabelKind(TODAY, TODAY)).toBe("today");
    expect(dayLabelKind("2026-12-09", TODAY)).toBe("yesterday");
    expect(dayLabelKind("2026-12-01", TODAY)).toBe("weekday");
    expect(dayLabelKind("2025-12-31", "2026-01-01")).toBe("yesterday");
    expect(dayLabelKind("2025-12-24", TODAY)).toBe("otherYear");

    expect(historyDayLabel(TODAY, TODAY)).toBe("aujourd'hui");
    expect(historyDayLabel("2026-12-09", TODAY)).toBe("hier");
    expect(historyDayLabel("2026-12-02", TODAY)).toBe("mercredi 2 décembre");
    expect(historyDayLabel("2026-12-01", TODAY)).toBe("mardi 1er décembre");
    expect(historyDayLabel("2025-12-09", TODAY)).toBe("9 déc. 2025");
    expect(historyMonthLabel("2026-12")).toBe("décembre 2026");
  });
});

describe("progressSummary", () => {
  it("counts live days and this month's, hidden at 0", async () => {
    expect(progressSummary([], TODAY)).toBeNull();
    const one = await buildHistory(PROJECT_ID, ["2026-11-20"]);
    expect(progressSummary(one, TODAY)).toEqual({ total: 1, thisMonth: 0 });
    expect(progressSummaryText({ total: 1, thisMonth: 0 })).toBe("1 jour d'avancée");
    expect(progressSummaryText({ total: 1, thisMonth: 1 })).toBe(
      "1 jour d'avancée, dont 1 ce mois-ci",
    );
    expect(progressSummaryText({ total: 14, thisMonth: 5 })).toBe(
      "14 jours d'avancée, dont 5 ce mois-ci",
    );
    const mixed = [
      ...(await buildHistory(PROJECT_ID, ["2026-12-10", "2026-12-01", "2026-11-30"])),
      await buildProgress({ progressOn: "2026-12-04", deletedAt: "2026-12-04T10:00:00.000Z" }),
    ];
    expect(progressSummary(mixed, TODAY)).toEqual({ total: 3, thisMonth: 2 });
  });
});
