import { describe, expect, it, vi } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbReadingGoalRepository } from "@/adapters/indexeddb/reading-goal-repository";
import { createIndexedDbWatchGoalRepository } from "@/adapters/indexeddb/watch-goal-repository";
import { createReadingSettings } from "@/application/books/reading-settings";
import { createWatchSettings } from "@/application/movies/watch-settings";
import { ANNUAL_GOAL_MAX, AnnualGoalError } from "@/application/shared/annual-goal";

let counter = 0;

/** The year goals over the real store of the device. */
async function world() {
  const db = await openMuniDb(`year-goals-${(counter += 1)}`);
  let clock = Date.parse("2026-12-23T10:00:00.000Z");
  const now = () => (clock += 1_000);
  const open = () => ({
    reading: createReadingSettings({ repository: createIndexedDbReadingGoalRepository(db), now }),
    watching: createWatchSettings({ repository: createIndexedDbWatchGoalRepository(db), now }),
  });
  return { db, open, ...open() };
}

describe("the goal of a year", () => {
  it("is stored with its stamp, the film goal apart", async () => {
    const { db, reading, watching } = await world();
    const goal = await reading.setAnnualGoal(2026, 12);
    expect(goal).toEqual({
      year: 2026,
      targetCount: 12,
      fieldsUpdatedAt: { targetCount: "2026-12-23T10:00:01.000Z" },
    });
    expect(await reading.getAnnualGoal(2026)).toEqual(goal);
    expect(await watching.getAnnualGoal(2026)).toBeUndefined();
    await watching.setAnnualGoal(2026, 20);
    expect(await db.get("meta", "readingGoals")).toEqual([goal]);
    expect((await watching.getAnnualGoal(2026))!.targetCount).toBe(20);
  });

  it("keeps both of two writes made at once, from two parts of the app", async () => {
    const { open } = await world();
    const [page, other] = [open().reading, open().reading];
    await Promise.all([
      page.editAnnualGoal(2026, () => ({ targetCount: 12 })),
      other.editAnnualGoal(2027, () => ({ targetCount: 20 })),
      page.setAnnualGoal(2028, 30),
    ]);
    const targets = await Promise.all([2026, 2027, 2028].map((year) => other.getAnnualGoal(year)));
    expect(targets.map((goal) => goal?.targetCount)).toEqual([12, 20, 30]);
  });

  it("is edited as what the settings store, from the number as it is now", async () => {
    const { reading } = await world();
    const told = vi.fn();
    const stop = reading.subscribe(told);
    expect(await reading.editAnnualGoal(2026, () => ({ targetCount: 12 }))).toEqual({
      before: { targetCount: null },
      after: { targetCount: 12 },
    });
    expect(await reading.getAnnualGoal(2026)).toEqual({
      year: 2026,
      targetCount: 12,
      fieldsUpdatedAt: { targetCount: "2026-12-23T10:00:01.000Z" },
    });
    const more = ({ targetCount }: { targetCount: number | null }) => ({
      targetCount: (targetCount ?? 0) + 1,
    });
    await Promise.all([reading.editAnnualGoal(2026, more), reading.editAnnualGoal(2026, more)]);
    expect((await reading.getAnnualGoal(2026))!.targetCount).toBe(14);
    expect(told).toHaveBeenCalledTimes(3);
    stop();
  });

  it("writes and tells nothing when the number is the one it has", async () => {
    const { reading } = await world();
    const goal = await reading.setAnnualGoal(2026, 12);
    const told = vi.fn();
    reading.subscribe(told);
    const { before, after } = await reading.editAnnualGoal(2026, () => ({ targetCount: 12 }));
    expect(after).toBe(before);
    await reading.editAnnualGoal(2027, () => ({ targetCount: null }));
    expect(await reading.getAnnualGoal(2026)).toEqual(goal);
    expect(told).not.toHaveBeenCalled();
  });

  it("goes with its number, and leaves the other years", async () => {
    const { db, reading } = await world();
    const kept = await reading.setAnnualGoal(2025, 10);
    await reading.setAnnualGoal(2026, 12);
    await reading.editAnnualGoal(2026, () => ({ targetCount: null }));
    expect(await db.get("meta", "readingGoals")).toEqual([kept]);
  });

  it.each([0, -1, 2.5, Number.NaN, ANNUAL_GOAL_MAX + 1])(
    "refuses %s, and keeps the number there was",
    async (targetCount) => {
      const { reading } = await world();
      const goal = await reading.setAnnualGoal(2026, 12);
      const edit = reading.editAnnualGoal(2026, () => ({ targetCount }));
      await expect(edit).rejects.toBeInstanceOf(AnnualGoalError);
      await expect(reading.setAnnualGoal(2026, targetCount)).rejects.toThrow(AnnualGoalError);
      expect(await reading.getAnnualGoal(2026)).toEqual(goal);
    },
  );

  it("puts back a larger number set before there was a limit", async () => {
    const { reading } = await world();
    await reading.editAnnualGoal(2026, () => ({ targetCount: 20_000 }), { restoring: true });
    expect((await reading.getAnnualGoal(2026))!.targetCount).toBe(20_000);
  });
});
