import { describe, expect, it } from "vitest";

import { buildRecapSnapshot } from "@/application/recap/build-recap-snapshot";
import { loadWeekSentence } from "@/application/today/week-sentence";
import { ideasRecapSentence } from "@/components/recap/recap-ideas-copy";
import { summarizeIdeas, type IdeaRecapEntry } from "@/domain/ideas/ideas-recap";
import type { Item } from "@/domain/item";

import { buildIdea } from "../ideas/fixtures";
import { createRecapTestDeps } from "./recap-fixtures";

/** 021 T2145 (US5, SC-010): « 8 idées notées, 2 réalisées » in the récap; nothing else moves. */

const NOVEMBER = { startDate: "2026-11-01", endDate: "2026-11-30" };

function entry(id: string, notedOn: string, realizedOn: string | null = null): IdeaRecapEntry {
  return { id, title: `Idée ${id}`, notedOn, realizedOn, deleted: false };
}

describe("summarizeIdeas", () => {
  it("counts ideas noted in the period and ideas realised in it, wherever they were noted", () => {
    const entries = [
      ...Array.from({ length: 8 }, (_, i) =>
        entry(`n${i}`, `2026-11-${String(i + 2).padStart(2, "0")}`),
      ),
      entry("r1", "2026-11-03", "2026-11-20"),
      entry("r2", "2026-11-04", "2026-11-25"),
      // Noted in October, realised in November: counts in November's realised only.
      entry("oct", "2026-10-12", "2026-11-10"),
      { ...entry("gone", "2026-11-05", "2026-11-06"), deleted: true },
      entry("dec", "2026-12-01"),
    ];
    const recap = summarizeIdeas(entries, NOVEMBER);
    expect(recap).toMatchObject({ noted: 10, realized: 3 });
    // Newest realisation first.
    expect(recap!.lines.map((line) => [line.id, line.realizedOn])).toEqual([
      ["r2", "2026-11-25"],
      ["r1", "2026-11-20"],
      ["oct", "2026-11-10"],
    ]);
    expect(summarizeIdeas(entries, { startDate: "2026-10-01", endDate: "2026-10-31" })).toEqual({
      noted: 1,
      realized: 0,
      lines: [],
    });
  });

  it("works for a week and a year", () => {
    const entries = [
      entry("a", "2026-11-09"),
      entry("b", "2026-11-12", "2026-11-14"),
      entry("c", "2026-03-01"),
    ];
    expect(
      summarizeIdeas(entries, { startDate: "2026-11-09", endDate: "2026-11-15" }),
    ).toMatchObject({
      noted: 2,
      realized: 1,
    });
    expect(
      summarizeIdeas(entries, { startDate: "2026-01-01", endDate: "2026-12-31" }),
    ).toMatchObject({
      noted: 3,
      realized: 1,
    });
  });

  it("is null for a period without ideas noted or realised", () => {
    expect(summarizeIdeas([entry("a", "2026-10-02")], NOVEMBER)).toBeNull();
    expect(summarizeIdeas([], NOVEMBER)).toBeNull();
  });
});

describe("ideasRecapSentence", () => {
  it.each([
    [8, 2, "8 idées notées, 2 réalisées"],
    [3, 0, "3 idées notées"],
    [0, 2, "2 idées réalisées"],
    [1, 1, "1 idée notée, 1 réalisée"],
    [0, 1, "1 idée réalisée"],
  ])("%i noted, %i realised: « %s »", (noted, realized, expected) => {
    expect(ideasRecapSentence({ noted, realized, lines: [] })).toBe(expected);
  });
});

function idea(notes: string, createdAt: string, realizedAt?: string): Item {
  const base = buildIdea({ notes, createdAt, status: realizedAt ? "realized" : "open" });
  return realizedAt
    ? {
        ...base,
        fieldsUpdatedAt: { ...base.fieldsUpdatedAt, status: `${Date.parse(realizedAt)}-0-dev1` },
      }
    : base;
}

describe("buildRecapSnapshot with ideas", () => {
  it("adds the ideas summary on Paris days, and a period with only ideas is not empty", async () => {
    const deps = createRecapTestDeps();
    const ideas = [
      idea("Noted in November", "2026-11-03T10:00:00.000Z"),
      // 23:30 UTC on 31 October is 1 November in Paris.
      idea("Late night", "2026-10-31T23:30:00.000Z"),
      idea(
        "Realised in November\nsecond line",
        "2026-10-02T10:00:00.000Z",
        "2026-11-20T10:00:00.000Z",
      ),
      { ...idea("Deleted", "2026-11-04T10:00:00.000Z"), deletedAt: "2026-11-05T10:00:00.000Z" },
    ];
    for (const item of ideas) await deps.items.put(item, { enqueue: false });

    const snapshot = await buildRecapSnapshot({
      period: { granularity: "month", anchorDate: "2026-11-15", timeZone: "Europe/Paris" },
      deps,
      todayDateKey: "2026-12-10",
    });

    expect(snapshot.ideas).toEqual({
      noted: 2,
      realized: 1,
      lines: [{ id: ideas[2]!.id, title: "Realised in November", realizedOn: "2026-11-20" }],
    });
    expect(snapshot.empty).toBe(false);
    // FR-051: ideas are not domain events — no section, no count, no heatmap day.
    expect(snapshot.sections).toEqual([]);
    expect(snapshot.totalCount).toBe(0);
    expect(snapshot.activityDays.every((day) => day.eventCount === 0)).toBe(true);
  });

  it("has no ideas summary in a month without ideas, and Ta semaine ignores ideas", async () => {
    const deps = createRecapTestDeps();
    await deps.items.put(idea("Old", "2026-01-03T10:00:00.000Z", "2026-12-08T10:00:00.000Z"), {
      enqueue: false,
    });
    const snapshot = await buildRecapSnapshot({
      period: { granularity: "month", anchorDate: "2026-06-15", timeZone: "Europe/Paris" },
      deps,
      todayDateKey: "2026-12-10",
    });
    expect(snapshot.ideas).toBeNull();
    expect(snapshot.empty).toBe(true);
    expect(await loadWeekSentence(deps, "2026-12-10", "Europe/Paris")).toBeNull();
  });
});
