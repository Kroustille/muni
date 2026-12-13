import { describe, expect, it } from "vitest";

import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import { createMemoriesHighlightsQuery } from "@/application/memories-growth/highlights";
import {
  ALL_TIMELINE_FILTER,
  createTimelineUseCases,
} from "@/application/memories-growth/timeline";
import type { SyncedLocalStore } from "@/application/ports/memories-growth-repositories";
import type { Achievement } from "@/domain/achievement";
import { updateItem } from "@/domain/item";
import type { Souvenir } from "@/domain/souvenir";
import { makeItem } from "../../helpers/item-repository.contract";
import { createRecapTestDeps } from "../recap/recap-fixtures";
import { buildAchievement, buildSouvenir } from "./fixtures";

/**
 * SC-002 (T1582): Fil de vie shows the current month in under a second with five years of mixed
 * history. The phone is slower than the test machine, so the budget here is a quarter of that.
 */

/** 2026-12-09 at noon in Paris. */
const NOW = Date.UTC(2026, 11, 9, 11, 0, 0);
const DAYS = 5 * 365;
const BUDGET_MS = 250;

class MemoryStore<T extends { id: string; deletedAt: string | null }> implements Pick<
  SyncedLocalStore<T>,
  "list" | "subscribe"
> {
  constructor(private readonly rows: T[]) {}
  async list() {
    return this.rows.filter((row) => row.deletedAt === null);
  }
  subscribe() {
    return () => {};
  }
}

const uuid = (n: number) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** `days` days before 2026-12-09, as `YYYY-MM-DD`. */
function dayBefore(days: number): string {
  return new Date(NOW - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Five years of a busy life: a souvenir every other day, a book a week, a film every three
 * days, a recipe cooked twice a week, a réalisation a month.
 */
async function fiveYears() {
  const recapDeps = createRecapTestDeps();
  const souvenirs: Souvenir[] = [];
  const achievements: Achievement[] = [];
  let n = 0;
  for (let day = 0; day < DAYS; day += 1) {
    const date = dayBefore(day);
    if (day % 2 === 0) {
      souvenirs.push(
        buildSouvenir({
          id: uuid((n += 1)),
          occurredOn: date,
          title: `Souvenir du ${date}`,
          favourite: day % 10 === 0,
        }),
      );
    }
    if (day % 7 === 0) {
      await recapDeps.items.put(
        updateItem(makeItem({ type: "book", status: "read", title: `Livre ${day}` }), {
          fieldsUpdatedAt: { read: `${date}T18:00:00.000Z` },
        }),
        { enqueue: false },
      );
    }
    if (day % 3 === 0) {
      await recapDeps.items.put(
        makeItem({ type: "movie", status: "watched", title: `Film ${day}`, watchedAt: date }),
        { enqueue: false },
      );
    }
    if (day % 30 === 0) {
      achievements.push(
        buildAchievement({ id: uuid((n += 1)), earnedOn: date, title: `Réalisation ${day}` }),
      );
    }
  }
  for (let recipe = 0; recipe < 20; recipe += 1) {
    const cookedDates = Array.from({ length: 26 }, (_, week) => dayBefore(recipe + week * 70));
    await recapDeps.items.put(
      makeItem({ type: "recipe", status: null, title: `Recette ${recipe}`, cookedDates }),
      { enqueue: false },
    );
  }
  return { recapDeps, souvenirs, achievements };
}

describe("Fil de vie with five years of history (SC-002)", () => {
  it("projects the current month well under a second", async () => {
    const { recapDeps, souvenirs, achievements } = await fiveYears();
    const timeline = createTimelineUseCases({
      souvenirs: new MemoryStore(souvenirs),
      achievements: new MemoryStore(achievements),
      domainEvents: createDomainEventsQuery(recapDeps),
      items: recapDeps.items,
      now: () => NOW,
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
    const { souvenirs, achievements } = await fiveYears();
    const query = createMemoriesHighlightsQuery({
      souvenirs: new MemoryStore(souvenirs),
      achievements: new MemoryStore(achievements),
    });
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
