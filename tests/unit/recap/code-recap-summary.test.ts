import { describe, expect, it } from "vitest";

import { codeRecapSummary } from "@/application/recap/code-recap-summary";
import { resolvePeriodBounds } from "@/application/recap/period";
import type { RecapAchievement, RecapPeriodGranularity } from "@/domain/recap";

const TODAY = "2026-12-10";

function line(occurredOn: string, project = "p1"): RecapAchievement {
  return {
    domainId: "code",
    occurredOn,
    sortInstant: `${occurredOn}T12:00:00.000Z`,
    title: project,
    sourceCodeProjectId: project,
    sourceCodeProgressId: `${project}:${occurredOn}`,
  };
}

const period = (granularity: RecapPeriodGranularity, anchorDate = TODAY) =>
  resolvePeriodBounds({ granularity, anchorDate, timeZone: "Europe/Paris" });

describe("codeRecapSummary (020 FR-026)", () => {
  const lines = [
    line("2026-12-01"),
    line("2026-12-01", "p2"),
    line("2026-12-08"),
    line("2026-12-09", "p2"),
  ];

  it("counts distinct days, with the phrase of the current period", () => {
    expect(codeRecapSummary(lines, period("month"), TODAY)).toEqual({
      kind: "days",
      count: 3,
      current: "month",
    });
    expect(codeRecapSummary(lines.slice(2), period("week"), TODAY)).toEqual({
      kind: "days",
      count: 2,
      current: "week",
    });
    expect(codeRecapSummary(lines, period("year"), TODAY)).toEqual({
      kind: "days",
      count: 3,
      current: "year",
    });
  });

  it("has no period phrase for a past period", () => {
    expect(codeRecapSummary([line("2026-11-03")], period("month", "2026-11-15"), TODAY)).toEqual({
      kind: "days",
      count: 1,
      current: null,
    });
  });

  it("counts projects for one day", () => {
    const day = [line(TODAY), line(TODAY, "p2"), line(TODAY, "p3")];
    expect(codeRecapSummary(day, period("day"), TODAY)).toEqual({ kind: "projects", count: 3 });
  });

  it("is null without a line", () => {
    expect(codeRecapSummary([], period("month"), TODAY)).toBeNull();
  });
});
