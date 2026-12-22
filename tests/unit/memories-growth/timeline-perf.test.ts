import { describe, expect, it } from "vitest";

import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import { createMemoriesHighlightsQuery } from "@/application/memories-growth/highlights";
import {
  ALL_TIMELINE_FILTER,
  createTimelineUseCases,
} from "@/application/memories-growth/timeline";
import { createLife, fiveYears } from "./life-fixtures";

/**
 * SC-002 (T1582): Fil de vie shows the current month in under a second with five years of mixed
 * history. The phone is slower than the test machine, so the budget here is a quarter of that.
 */

const BUDGET_MS = 250;

describe("Fil de vie with five years of history (SC-002)", () => {
  it("projects the current month well under a second", async () => {
    const life = await createLife(fiveYears());
    const timeline = createTimelineUseCases({
      souvenirs: life.souvenirs,
      achievements: life.achievements,
      domainEvents: createDomainEventsQuery(life.recap()),
      items: life.items,
      now: life.now,
    });

    // Warm-up (first-call JIT), then the measured open.
    await timeline.listTimelineMonth({ year: 2026, month: 11, filter: ALL_TIMELINE_FILTER });
    const started = performance.now();
    const month = await timeline.listTimelineMonth({
      year: 2026,
      month: 12,
      filter: ALL_TIMELINE_FILTER,
    });
    const elapsed = performance.now() - started;

    expect(month.days.length).toBeGreaterThan(0);
    expect(month.hasEarlier).toBe(true);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("gathers a year's Moments forts just as fast", async () => {
    const { souvenirs, achievements } = await createLife(fiveYears());
    const query = createMemoriesHighlightsQuery({ souvenirs, achievements });
    const started = performance.now();
    const highlights = await query.forPeriod({
      granularity: "year",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
    });
    expect(performance.now() - started).toBeLessThan(BUDGET_MS);
    expect(highlights?.souvenirs).toHaveLength(10);
    expect(highlights?.moreSouvenirs).toBeGreaterThan(100);
  });
});
