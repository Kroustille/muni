import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadRecentExerciseIds, rememberExerciseId } from "@/application/fitness/recent-exercises";

const RECENT_KEY = "muni.fitness.recentExercises";

describe("recent exercises (FR-026, exercise picker « Récemment utilisés »)", () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts empty", () => {
    expect(loadRecentExerciseIds()).toEqual([]);
  });

  it("lists an exercise as soon as it is remembered, so the next opening of the picker shows it", () => {
    rememberExerciseId("pompes");
    expect(loadRecentExerciseIds()).toEqual(["pompes"]);

    rememberExerciseId("squat");
    expect(loadRecentExerciseIds()).toEqual(["squat", "pompes"]);
  });

  it("moves an exercise picked again to the front without duplicating it", () => {
    rememberExerciseId("pompes");
    rememberExerciseId("squat");
    rememberExerciseId("pompes");
    expect(loadRecentExerciseIds()).toEqual(["pompes", "squat"]);
  });

  it("keeps the 12 most recent exercises", () => {
    for (let i = 1; i <= 14; i += 1) rememberExerciseId(`ex-${i}`);
    const ids = loadRecentExerciseIds();
    expect(ids).toHaveLength(12);
    expect(ids[0]).toBe("ex-14");
    expect(ids.at(-1)).toBe("ex-3");
  });

  it("ignores unreadable or foreign stored values", () => {
    storage.set(RECENT_KEY, "{not json");
    expect(loadRecentExerciseIds()).toEqual([]);

    storage.set(RECENT_KEY, JSON.stringify({ ids: ["pompes"] }));
    expect(loadRecentExerciseIds()).toEqual([]);

    storage.set(RECENT_KEY, JSON.stringify(["pompes", 3, null, "squat"]));
    expect(loadRecentExerciseIds()).toEqual(["pompes", "squat"]);
  });

  it("returns nothing and stores nothing where localStorage does not exist (server render)", () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("localStorage", undefined);
    expect(loadRecentExerciseIds()).toEqual([]);
    expect(() => rememberExerciseId("pompes")).not.toThrow();
  });
});
