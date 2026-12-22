import { describe, expect, it } from "vitest";

import { createDomainEventsQuery } from "@/application/memories-growth/domain-events";
import {
  createLife,
  LIFE_TODAY,
  LIFE_ZONE,
  randomLife,
  seededYear,
  type LifeRows,
} from "./life-fixtures";

/** The 027 fixtures themselves: a property test proves nothing on histories that hold nothing. */

const SEEDS = Array.from({ length: 30 }, (_, seed) => seed);
const EVERYTHING = { startDate: "0001-01-01", endDate: "9999-12-31", timeZone: LIFE_ZONE };

describe("randomLife", () => {
  it("replays the same history for the same seed", async () => {
    // Stamps of the séances come from the shared sport fixtures, ids of their exercises too.
    const { workouts: first, ...one } = await randomLife(7);
    const { workouts: second, ...two } = await randomLife(7);
    expect(two).toEqual(one);
    const days = (rows: LifeRows["workouts"]) => rows.map((row) => [row.id, row.completedAt]);
    expect(days(second)).toEqual(days(first));
    expect((await randomLife(8)).souvenirs).not.toEqual(one.souvenirs);
  });

  it("holds every source, deleted rows and days after today", async () => {
    const lives = await Promise.all(SEEDS.map((seed) => randomLife(seed)));
    const { checkins, readingGoals, watchGoals, ...sources } = lives[0]!;
    expect([checkins, readingGoals, watchGoals]).toEqual([[], [], []]);
    for (const source of Object.keys(sources) as (keyof LifeRows)[]) {
      expect(
        lives.some((life) => life[source].length > 0),
        source,
      ).toBe(true);
    }
    const souvenirs = lives.flatMap((life) => life.souvenirs);
    expect(souvenirs.some((row) => row.deletedAt !== null)).toBe(true);
    expect(souvenirs.some((row) => row.occurredOn > LIFE_TODAY)).toBe(true);

    const domains = new Set<string>();
    for (const rows of lives) {
      const { recap } = await createLife(rows);
      const lines = await createDomainEventsQuery(recap()).list(EVERYTHING);
      for (const line of lines) domains.add(line.domainId);
    }
    expect(domains.size).toBe(7);
  });
});

describe("createLife", () => {
  it("counts each list read, by name", async () => {
    const { reads, recap, readingDays } = await createLife(await seededYear());
    await createDomainEventsQuery(recap()).list(EVERYTHING);
    expect(reads.all()).toEqual({
      "items:book": 1,
      "items:idea": 1,
      "items:movie": 1,
      "items:music_track": 1,
      "items:recipe": 1,
      "music.compositions": 1,
      "music.djSets": 1,
      "music.logs": 1,
      "music.sessions": 1,
      "plants.care": 1,
      "plants.milestones": 1,
      progress: 1,
      projects: 1,
      workouts: 1,
    });

    reads.clear();
    await readingDays.list(EVERYTHING);
    expect(reads.all()).toEqual({ "items:book": 1, readingDays: 1 });
    expect(reads.of("workouts")).toBe(0);
  });
});
