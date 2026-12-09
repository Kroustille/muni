import { describe, expect, it } from "vitest";

import {
  isVirtualGoalId,
  virtualGoalId,
  virtualGoalsFrom,
} from "@/application/memories-growth/virtual-goals";

describe("virtual goals (015 R6)", () => {
  it("projects reading and watch year goals as read-only annual goals", () => {
    const goals = virtualGoalsFrom({
      readingGoals: [{ year: 2026, targetCount: 20 }],
      watchGoals: [{ year: 2026, targetCount: 30 }],
      fromYear: 2026,
    });
    expect(goals).toEqual([
      {
        id: "reading_goal:2026",
        source: "reading_goal",
        year: 2026,
        metric: "books",
        periodKind: "year",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        targetKind: "domain_count",
        targetCount: 20,
        excludeEpisodes: false,
        href: "/books/insights",
      },
      {
        id: "watch_goal:2026",
        source: "watch_goal",
        year: 2026,
        metric: "movies",
        periodKind: "year",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        targetKind: "domain_count",
        targetCount: 30,
        excludeEpisodes: true,
        href: "/movies/insights",
      },
    ]);
  });

  it("keeps this year and later ones, newest year first, reading before watching", () => {
    const goals = virtualGoalsFrom({
      readingGoals: [
        { year: 2025, targetCount: 12 },
        { year: 2026, targetCount: 20 },
        { year: 2027, targetCount: 24 },
      ],
      watchGoals: [{ year: 2027, targetCount: 10 }],
      fromYear: 2026,
    });
    expect(goals.map((goal) => goal.id)).toEqual([
      "reading_goal:2027",
      "watch_goal:2027",
      "reading_goal:2026",
    ]);
  });

  it("ignores rows without a usable target", () => {
    expect(
      virtualGoalsFrom({
        readingGoals: [{ year: 2026, targetCount: 0 }],
        watchGoals: [],
        fromYear: 2026,
      }),
    ).toEqual([]);
  });

  it("recognises its ids, which never collide with stored goal uuids", () => {
    expect(virtualGoalId("reading_goal", 2026)).toBe("reading_goal:2026");
    expect(isVirtualGoalId("watch_goal:2026")).toBe(true);
    expect(isVirtualGoalId("b1111111-2222-4333-8444-555555555555")).toBe(false);
  });
});
